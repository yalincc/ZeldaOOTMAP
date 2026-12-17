package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func mustHash(data []byte) string {
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])
}

func TestUpdaterIncrementalMapAndNav(t *testing.T) {
	// 1. 构造模拟远端站点目录（根下放地图文件，update/ 下放 manifest.json + files/<sha256>）
	remoteRoot := t.TempDir()
	mapKeep := []byte("unchanged map content")
	mapNew := []byte("updated app.js v1.1.0")
	navExeNew := []byte("MZ-new-ootnavi-binary-v1.1.0")

	if err := os.MkdirAll(filepath.Join(remoteRoot, "js"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(remoteRoot, "update", "files"), 0755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(remoteRoot, "index.html"), mapKeep, 0644)
	_ = os.WriteFile(filepath.Join(remoteRoot, "js", "app.js"), mapNew, 0644)
	_ = os.WriteFile(filepath.Join(remoteRoot, "update", "files", mustHash(navExeNew)), navExeNew, 0644)

	man := updManifest{
		Schema:    1,
		Generated: "2026-12-11T21:00:00+0800",
		Nav: &updSection{
			Version: "v9.9.9",
			Build:   "abcd1234",
			Notes:   []string{"适配 longshot-game.exe"},
			URLMode: "hash",
			Files: []updEntry{
				{Path: "OOTNavi.exe", Hash: mustHash(navExeNew), Size: int64(len(navExeNew))},
			},
			Count: 1,
			Bytes: int64(len(navExeNew)),
		},
		Map: &updSection{
			Version: "V9.9.9",
			Build:   "ef567890",
			Notes:   []string{"离线地图增量更新"},
			URLMode: "path",
			Files: []updEntry{
				{Path: "index.html", Hash: mustHash(mapKeep), Size: int64(len(mapKeep))},
				{Path: "js/app.js", Hash: mustHash(mapNew), Size: int64(len(mapNew))},
			},
			Count: 2,
			Bytes: int64(len(mapKeep) + len(mapNew)),
		},
	}
	mb, _ := json.Marshal(man)
	_ = os.WriteFile(filepath.Join(remoteRoot, "update", "manifest.json"), mb, 0644)

	srv := httptest.NewServer(http.FileServer(http.Dir(remoteRoot)))
	defer srv.Close()

	// 2. 构造本地目录：已有旧 OOTNavi.exe + 未变的 index.html + 旧版 js/app.js
	localDir := t.TempDir()
	_ = os.WriteFile(filepath.Join(localDir, "OOTNavi.exe"), []byte("MZ-old-binary"), 0644)
	_ = os.MkdirAll(filepath.Join(localDir, "app", "js"), 0755)
	_ = os.WriteFile(filepath.Join(localDir, "app", "index.html"), mapKeep, 0644)
	_ = os.WriteFile(filepath.Join(localDir, "app", "js", "app.js"), []byte("old app.js"), 0644)
	_ = os.WriteFile(filepath.Join(localDir, "update-source.txt"), []byte(srv.URL+"/update/"), 0644)

	u := NewUpdater(localDir)
	snap := u.Check()
	if snap.CheckErr != "" {
		t.Fatalf("Check failed: %s", snap.CheckErr)
	}
	// 增量验证：index.html 哈希一致被跳过，只应更新 1 个文件（js/app.js）
	if !snap.MapReady || snap.MapChangedCount != 1 {
		t.Fatalf("expected MapChangedCount=1, got ready=%v count=%d", snap.MapReady, snap.MapChangedCount)
	}
	if !snap.NavReady || snap.NavChangedCount != 1 {
		t.Fatalf("expected NavChangedCount=1, got ready=%v count=%d", snap.NavReady, snap.NavChangedCount)
	}

	// 3. 执行地图增量更新
	if res := u.StartUpdate("map"); res != "started" {
		t.Fatalf("StartUpdate(map) = %s", res)
	}
	for i := 0; i < 60; i++ {
		if !u.Snapshot().Busy {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	afterMap := u.Snapshot()
	if afterMap.Phase != "done" || afterMap.MapReady {
		t.Fatalf("map update failed: phase=%s err=%s ready=%v", afterMap.Phase, afterMap.ErrMsg, afterMap.MapReady)
	}
	gotAppJS, _ := os.ReadFile(filepath.Join(localDir, "app", "js", "app.js"))
	if string(gotAppJS) != string(mapNew) {
		t.Fatalf("app.js content mismatch: %q", string(gotAppJS))
	}

	// 4. 执行导航本体热替换（旧 exe 应改名为 .old，pendingRestart=true）
	if res := u.StartUpdate("nav"); res != "started" {
		t.Fatalf("StartUpdate(nav) = %s", res)
	}
	for i := 0; i < 60; i++ {
		if !u.Snapshot().Busy {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	afterNav := u.Snapshot()
	if afterNav.Phase != "done" || afterNav.NavReady || !afterNav.PendingRestart {
		t.Fatalf("nav update failed: phase=%s err=%s ready=%v restart=%v", afterNav.Phase, afterNav.ErrMsg, afterNav.NavReady, afterNav.PendingRestart)
	}
	if _, err := os.Stat(filepath.Join(localDir, "OOTNavi.exe.old")); err != nil {
		t.Fatalf("expected OOTNavi.exe.old backup: %v", err)
	}

	// 5. 模拟重启：NewUpdater 应自动清理 .old
	u2 := NewUpdater(localDir)
	_ = u2
	if _, err := os.Stat(filepath.Join(localDir, "OOTNavi.exe.old")); !os.IsNotExist(err) {
		t.Fatalf("expected OOTNavi.exe.old cleaned on restart")
	}
}


func TestCompareSemVer(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"v1.1.0", "v1.1.0", 0},
		{"V1.1.0", "v1.1.0", 0},
		{"v1.1.1", "v1.1.0", 1},
		{"v1.2.0", "v1.1.9", 1},
		{"v1.0.9", "v1.1.0", -1},
		{"v2.0.0", "v1.9.9", 1},
	}
	for _, tc := range cases {
		if got := compareSemVer(tc.a, tc.b); got != tc.want {
			t.Fatalf("compareSemVer(%q, %q) = %d, want %d", tc.a, tc.b, got, tc.want)
		}
	}
}
