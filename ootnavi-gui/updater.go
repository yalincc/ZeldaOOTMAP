package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

var reAppVersion = regexp.MustCompile(`APP_VERSION\s*=\s*["']([^"']+)["']`)

// parseSemVer 将 "v1.2.3" / "V1.2.3" / "1.2.3-beta" 拆成 [major, minor, patch]。
func parseSemVer(v string) ([3]int, bool) {
	s := strings.TrimSpace(v)
	s = strings.TrimLeft(s, "vV")
	if idx := strings.IndexAny(s, "-+ "); idx >= 0 {
		s = s[:idx]
	}
	if s == "" {
		return [3]int{}, false
	}
	parts := strings.Split(s, ".")
	var out [3]int
	for i := 0; i < len(parts) && i < 3; i++ {
		n, err := strconv.Atoi(parts[i])
		if err != nil {
			return [3]int{}, false
		}
		out[i] = n
	}
	return out, true
}

// compareSemVer 严格按主.次.修比较版本号：a > b 返回 1，a < b 返回 -1，相等或不可比较返回 0。
func compareSemVer(a, b string) int {
	va, oka := parseSemVer(a)
	vb, okb := parseSemVer(b)
	if !oka || !okb {
		return 0
	}
	for i := 0; i < 3; i++ {
		if va[i] > vb[i] {
			return 1
		}
		if va[i] < vb[i] {
			return -1
		}
	}
	return 0
}

func detectLocalMapVersion(workDir string) string {
	p := filepath.Join(workDir, "app", "js", "app.js")
	b, err := os.ReadFile(p)
	if err != nil {
		return ""
	}
	if len(b) > 4096 {
		b = b[:4096]
	}
	m := reAppVersion.FindSubmatch(b)
	if len(m) < 2 {
		return ""
	}
	return "V" + strings.TrimLeft(string(m[1]), "vV")
}

const updateDefaultBase = "https://oot.yalin.site/update/"
const updStateRelPath = ".update/state.json"

type updEntry struct {
	Path string `json:"p"`
	Hash string `json:"h"`
	Size int64  `json:"s"`
}

type updSection struct {
	Version  string     `json:"version"`
	Build    string     `json:"build,omitempty"`
	Notes    []string   `json:"notes"`
	Files    []updEntry `json:"files"`
	Count    int        `json:"count"`
	Bytes    int64      `json:"bytes"`
	FilesURL string     `json:"filesUrl,omitempty"`
	URLMode  string     `json:"urlMode,omitempty"` // "path" | "hash"
}

type updManifest struct {
	Schema    int         `json:"schema"`
	Generated string      `json:"generated"`
	FilesURL  string      `json:"filesUrl"`
	Nav       *updSection `json:"nav"`
	Map       *updSection `json:"map"`
}

type updApplied struct {
	NavVersion     string `json:"navVersion"`
	NavBuild       string `json:"navBuild,omitempty"`
	MapVersion     string `json:"mapVersion"`
	MapBuild       string `json:"mapBuild,omitempty"`
	AppliedAt      string `json:"appliedAt"`
	PendingRestart bool   `json:"pendingRestart"`
}

// UpdateSnapshot 暴露给前端渲染的轻量更新状态。
type UpdateSnapshot struct {
	BaseURL         string   `json:"baseUrl"`
	Checked         bool     `json:"checked"`
	CheckErr        string   `json:"checkErr,omitempty"`
	Busy            bool     `json:"busy"`
	Kind            string   `json:"kind,omitempty"`
	Phase           string   `json:"phase"` // idle|checking|downloading|verifying|applying|done|error
	Msg             string   `json:"msg,omitempty"`
	ErrMsg          string   `json:"errMsg,omitempty"`
	BytesDone       int64    `json:"bytesDone"`
	BytesTotal      int64    `json:"bytesTotal"`
	FilesDone       int      `json:"filesDone"`
	FilesTotal      int      `json:"filesTotal"`
	PendingRestart  bool     `json:"pendingRestart"`
	NavLocal        string   `json:"navLocal"`
	NavRemote       string   `json:"navRemote"`
	NavReady        bool     `json:"navReady"`
	NavChangedCount int      `json:"navChangedCount"`
	NavChangedBytes int64    `json:"navChangedBytes"`
	NavNotes        []string `json:"navNotes,omitempty"`
	MapLocal        string   `json:"mapLocal"`
	MapRemote       string   `json:"mapRemote"`
	MapReady        bool     `json:"mapReady"`
	MapInstalled    bool     `json:"mapInstalled"`
	MapChangedCount int      `json:"mapChangedCount"`
	MapChangedBytes int64    `json:"mapChangedBytes"`
	MapNotes        []string `json:"mapNotes,omitempty"`
}

type Updater struct {
	mu      sync.Mutex
	workDir string
	client  *http.Client

	man            *updManifest
	checked        bool
	checkErr       string
	busy           bool
	kind           string
	phase          string
	msg            string
	errMsg         string
	bytesDone      int64
	bytesTotal     int64
	filesDone      int
	filesTotal     int
	pendingRestart bool

	navDiff []updEntry
	mapDiff []updEntry
}

func NewUpdater(workDir string) *Updater {
	u := &Updater{
		workDir: workDir,
		phase:   "idle",
		client:  &http.Client{Timeout: 60 * time.Second},
	}
	u.cleanupOldFiles()
	return u
}

// cleanupOldFiles 启动时清理上次热替换遗留的 *.old 文件。
func (u *Updater) cleanupOldFiles() {
	entries, err := os.ReadDir(u.workDir)
	if err != nil {
		return
	}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".old") {
			_ = os.Remove(filepath.Join(u.workDir, e.Name()))
		}
	}
}

func (u *Updater) updateBase() string {
	if v := strings.TrimSpace(os.Getenv("OOTNAVI_UPDATE_BASE")); v != "" {
		return strings.TrimRight(v, "/") + "/"
	}
	if b, err := os.ReadFile(filepath.Join(u.workDir, "update-source.txt")); err == nil {
		if v := strings.TrimSpace(string(b)); v != "" {
			return strings.TrimRight(v, "/") + "/"
		}
	}
	return updateDefaultBase
}

func (u *Updater) readApplied() updApplied {
	var st updApplied
	if b, err := os.ReadFile(filepath.Join(u.workDir, updStateRelPath)); err == nil {
		_ = json.Unmarshal(b, &st)
	}
	return st
}

func (u *Updater) writeApplied(st updApplied) {
	p := filepath.Join(u.workDir, updStateRelPath)
	_ = os.MkdirAll(filepath.Dir(p), 0755)
	if b, err := json.MarshalIndent(st, "", "  "); err == nil {
		_ = os.WriteFile(p, b, 0644)
	}
}

func sha256File(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func isSafeRelPath(p string) bool {
	if p == "" || strings.HasPrefix(p, "/") || strings.HasPrefix(p, "\\") || strings.Contains(p, ":") {
		return false
	}
	clean := filepath.Clean(filepath.FromSlash(p))
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return false
	}
	return true
}

func diffSection(rootDir string, sec *updSection) []updEntry {
	if sec == nil {
		return nil
	}
	var diff []updEntry
	for _, e := range sec.Files {
		if !isSafeRelPath(e.Path) {
			continue
		}
		localPath := filepath.Join(rootDir, filepath.FromSlash(e.Path))
		h, err := sha256File(localPath)
		if err != nil || !strings.EqualFold(h, e.Hash) {
			diff = append(diff, e)
		}
	}
	return diff
}

func sumEntryBytes(entries []updEntry) int64 {
	var total int64
	for _, e := range entries {
		total += e.Size
	}
	return total
}

func (u *Updater) Check() UpdateSnapshot {
	u.mu.Lock()
	if u.busy {
		snap := u.snapshotLocked()
		u.mu.Unlock()
		return snap
	}
	u.busy = true
	u.phase = "checking"
	u.msg = "正在检查更新清单…"
	u.errMsg = ""
	u.checkErr = ""
	base := u.updateBase()
	u.mu.Unlock()

	manURL := base + "manifest.json?t=" + fmt.Sprintf("%d", time.Now().Unix())
	resp, err := u.client.Get(manURL)
	if err != nil {
		u.mu.Lock()
		u.busy = false
		u.checked = true
		u.phase = "error"
		u.checkErr = "无法连接更新服务器: " + err.Error()
		u.errMsg = u.checkErr
		snap := u.snapshotLocked()
		u.mu.Unlock()
		return snap
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		u.mu.Lock()
		u.busy = false
		u.checked = true
		u.phase = "error"
		u.checkErr = fmt.Sprintf("更新清单返回 HTTP %d", resp.StatusCode)
		u.errMsg = u.checkErr
		snap := u.snapshotLocked()
		u.mu.Unlock()
		return snap
	}

	var man updManifest
	if err := json.NewDecoder(resp.Body).Decode(&man); err != nil {
		u.mu.Lock()
		u.busy = false
		u.checked = true
		u.phase = "error"
		u.checkErr = "解析更新清单失败: " + err.Error()
		u.errMsg = u.checkErr
		snap := u.snapshotLocked()
		u.mu.Unlock()
		return snap
	}

	st := u.readApplied()
	localNavVer := guiVersion
	if compareSemVer(st.NavVersion, localNavVer) > 0 {
		localNavVer = st.NavVersion
	}

	var navDiff []updEntry
	if man.Nav != nil && compareSemVer(man.Nav.Version, localNavVer) > 0 {
		navDiff = diffSection(u.workDir, man.Nav)
	}

	appDir := filepath.Join(u.workDir, "app")
	mapInstalled := false
	if fi, err := os.Stat(filepath.Join(appDir, "index.html")); err == nil && !fi.IsDir() {
		mapInstalled = true
	}
	localMapVer := detectLocalMapVersion(u.workDir)
	if compareSemVer(st.MapVersion, localMapVer) > 0 {
		localMapVer = st.MapVersion
	}

	var mapDiff []updEntry
	if man.Map != nil {
		// 未安装离线地图时允许首次一键下载；已安装时仅当远端 SemVer 严格高于本地才提示更新
		if !mapInstalled || localMapVer == "" || compareSemVer(man.Map.Version, localMapVer) > 0 {
			mapDiff = diffSection(appDir, man.Map)
		}
	}

	u.mu.Lock()
	u.man = &man
	u.navDiff = navDiff
	u.mapDiff = mapDiff
	u.checked = true
	u.busy = false
	u.phase = "idle"
	u.msg = "检查完成"
	snap := u.snapshotLocked()
	u.mu.Unlock()

	if len(navDiff) > 0 || len(mapDiff) > 0 {
		log.Printf("[updater] 发现可更新项：导航 %d 个文件，离线地图 %d 个文件", len(navDiff), len(mapDiff))
	}
	return snap
}

func (u *Updater) entryDownloadURL(base string, sec *updSection, e updEntry) string {
	// 当使用本地覆盖源（update-source.txt / 环境变量）时，保持相对于 base 的结构便于本地测试
	isCustomBase := base != updateDefaultBase
	if strings.EqualFold(sec.URLMode, "path") {
		root := sec.FilesURL
		if isCustomBase {
			// 本地测试源：map 文件位于 base 的上级根（即 http://127.0.0.1:port/）
			if parsed, err := url.Parse(base); err == nil {
				parsed.Path = strings.TrimSuffix(parsed.Path, "update/")
				root = parsed.String()
			}
		}
		if root == "" {
			root = "https://oot.yalin.site/"
		}
		root = strings.TrimRight(root, "/") + "/"
		parts := strings.Split(e.Path, "/")
		for i, p := range parts {
			parts[i] = url.PathEscape(p)
		}
		return root + strings.Join(parts, "/")
	}
	filesRoot := sec.FilesURL
	if isCustomBase || filesRoot == "" {
		filesRoot = base + "files/"
	}
	return strings.TrimRight(filesRoot, "/") + "/" + e.Hash
}

// StartUpdate 异步执行指定类型（"nav" 或 "map"）的增量更新。
func (u *Updater) StartUpdate(kind string) string {
	if kind != "nav" && kind != "map" {
		return "invalid kind"
	}
	u.mu.Lock()
	if u.busy {
		u.mu.Unlock()
		return "busy"
	}
	if u.man == nil {
		u.mu.Unlock()
		return "not checked"
	}
	var sec *updSection
	var diff []updEntry
	var targetRoot string
	if kind == "nav" {
		sec = u.man.Nav
		diff = append([]updEntry(nil), u.navDiff...)
		targetRoot = u.workDir
	} else {
		sec = u.man.Map
		diff = append([]updEntry(nil), u.mapDiff...)
		targetRoot = filepath.Join(u.workDir, "app")
	}
	if sec == nil || len(diff) == 0 {
		u.mu.Unlock()
		return "up-to-date"
	}

	u.busy = true
	u.kind = kind
	u.phase = "downloading"
	u.errMsg = ""
	u.bytesDone = 0
	u.bytesTotal = sumEntryBytes(diff)
	u.filesDone = 0
	u.filesTotal = len(diff)
	u.msg = fmt.Sprintf("准备下载 %d 个文件…", len(diff))
	base := u.updateBase()
	u.mu.Unlock()

	go u.runUpdate(kind, base, sec, diff, targetRoot)
	return "started"
}

func (u *Updater) runUpdate(kind, base string, sec *updSection, diff []updEntry, targetRoot string) {
	fail := func(err error) {
		u.mu.Lock()
		u.busy = false
		u.phase = "error"
		u.errMsg = err.Error()
		u.msg = "更新失败"
		u.mu.Unlock()
		log.Printf("[updater] %s 更新失败: %v", kind, err)
	}

	stageDir := filepath.Join(u.workDir, ".update", "staging", kind)
	_ = os.RemoveAll(stageDir)
	if err := os.MkdirAll(stageDir, 0755); err != nil {
		fail(err)
		return
	}
	defer os.RemoveAll(stageDir)

	// 1. 下载并逐个校验 sha256
	for idx, e := range diff {
		dlURL := u.entryDownloadURL(base, sec, e)
		u.mu.Lock()
		u.phase = "downloading"
		u.msg = fmt.Sprintf("正在下载 (%d/%d): %s", idx+1, len(diff), e.Path)
		u.mu.Unlock()

		stagePath := filepath.Join(stageDir, filepath.FromSlash(e.Path))
		if err := os.MkdirAll(filepath.Dir(stagePath), 0755); err != nil {
			fail(err)
			return
		}
		if err := u.downloadAndVerify(dlURL, stagePath, e.Hash); err != nil {
			fail(fmt.Errorf("%s: %w", e.Path, err))
			return
		}
		u.mu.Lock()
		u.filesDone = idx + 1
		u.mu.Unlock()
	}

	// 2. 替换落地（带失败回滚；运行中的 exe 先改名 .old）
	u.mu.Lock()
	u.phase = "applying"
	u.msg = "校验通过，正在应用更新…"
	u.mu.Unlock()

	backupDir := filepath.Join(u.workDir, ".update", "backup", kind)
	_ = os.RemoveAll(backupDir)
	_ = os.MkdirAll(backupDir, 0755)
	defer os.RemoveAll(backupDir)

	type appliedRec struct {
		dst     string
		backup  string
		existed bool
		oldExe  string
	}
	var applied []appliedRec
	rollback := func() {
		for i := len(applied) - 1; i >= 0; i-- {
			rec := applied[i]
			_ = os.Remove(rec.dst)
			if rec.oldExe != "" {
				_ = os.Rename(rec.oldExe, rec.dst)
			} else if rec.existed {
				_ = copyFile(rec.backup, rec.dst)
			}
		}
	}

	if err := os.MkdirAll(targetRoot, 0755); err != nil {
		fail(err)
		return
	}

	needRestart := false
	for _, e := range diff {
		src := filepath.Join(stageDir, filepath.FromSlash(e.Path))
		dst := filepath.Join(targetRoot, filepath.FromSlash(e.Path))
		if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
			rollback()
			fail(err)
			return
		}
		rec := appliedRec{dst: dst}
		if _, err := os.Stat(dst); err == nil {
			rec.existed = true
			if kind == "nav" && strings.HasSuffix(strings.ToLower(dst), ".exe") {
				oldPath := dst + ".old"
				_ = os.Remove(oldPath)
				if err := os.Rename(dst, oldPath); err != nil {
					rollback()
					fail(fmt.Errorf("无法替换运行中程序 %s: %w", e.Path, err))
					return
				}
				rec.oldExe = oldPath
				needRestart = true
			} else {
				bk := filepath.Join(backupDir, filepath.FromSlash(e.Path))
				_ = os.MkdirAll(filepath.Dir(bk), 0755)
				if err := copyFile(dst, bk); err != nil {
					rollback()
					fail(err)
					return
				}
				rec.backup = bk
			}
		}
		if err := copyFile(src, dst); err != nil {
			rollback()
			fail(err)
			return
		}
		applied = append(applied, rec)
	}

	// 3. 记录本地状态并重算 diff
	st := u.readApplied()
	st.AppliedAt = time.Now().Format(time.RFC3339)
	if kind == "nav" {
		st.NavVersion = sec.Version
		st.NavBuild = sec.Build
		st.PendingRestart = needRestart
	} else {
		st.MapVersion = sec.Version
		st.MapBuild = sec.Build
	}
	u.writeApplied(st)

	newDiff := diffSection(targetRoot, sec)
	u.mu.Lock()
	if kind == "nav" {
		u.navDiff = newDiff
		if needRestart {
			u.pendingRestart = true
		}
	} else {
		u.mapDiff = newDiff
	}
	u.busy = false
	u.phase = "done"
	if kind == "nav" && needRestart {
		u.msg = fmt.Sprintf("导航程序 %s 更新完成，重启 OOTNavi 生效", sec.Version)
	} else if kind == "nav" {
		u.msg = fmt.Sprintf("导航程序 %s 更新完成", sec.Version)
	} else {
		u.msg = fmt.Sprintf("离线地图 %s 增量更新完成（更新 %d 个文件）", sec.Version, len(diff))
	}
	u.mu.Unlock()
	log.Printf("[updater] %s", u.msg)
}

func (u *Updater) downloadAndVerify(dlURL, dstPath, expectedHash string) error {
	resp, err := u.client.Get(dlURL)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d (%s)", resp.StatusCode, dlURL)
	}
	f, err := os.Create(dstPath)
	if err != nil {
		return err
	}
	h := sha256.New()
	buf := make([]byte, 32*1024)
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				return werr
			}
			_, _ = h.Write(buf[:n])
			u.mu.Lock()
			u.bytesDone += int64(n)
			u.mu.Unlock()
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			return rerr
		}
	}
	if err := f.Close(); err != nil {
		return err
	}
	got := hex.EncodeToString(h.Sum(nil))
	if !strings.EqualFold(got, expectedHash) {
		return fmt.Errorf("sha256 校验失败: got %s want %s", got[:12], expectedHash[:12])
	}
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

func (u *Updater) Snapshot() UpdateSnapshot {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.snapshotLocked()
}

func (u *Updater) snapshotLocked() UpdateSnapshot {
	st := u.readApplied()
	mapInstalled := false
	if fi, err := os.Stat(filepath.Join(u.workDir, "app", "index.html")); err == nil && !fi.IsDir() {
		mapInstalled = true
	}

	navLocal := guiVersion
	if compareSemVer(st.NavVersion, navLocal) > 0 {
		navLocal = st.NavVersion
	}
	mapLocal := detectLocalMapVersion(u.workDir)
	if compareSemVer(st.MapVersion, mapLocal) > 0 {
		mapLocal = st.MapVersion
	}
	if mapLocal == "" {
		if mapInstalled {
			mapLocal = "已安装"
		} else {
			mapLocal = "未安装"
		}
	}

	snap := UpdateSnapshot{
		BaseURL:         u.updateBase(),
		Checked:         u.checked,
		CheckErr:        u.checkErr,
		Busy:            u.busy,
		Kind:            u.kind,
		Phase:           u.phase,
		Msg:             u.msg,
		ErrMsg:          u.errMsg,
		BytesDone:       u.bytesDone,
		BytesTotal:      u.bytesTotal,
		FilesDone:       u.filesDone,
		FilesTotal:      u.filesTotal,
		PendingRestart:  u.pendingRestart,
		NavLocal:        navLocal,
		MapLocal:        mapLocal,
		MapInstalled:    mapInstalled,
		NavChangedCount: len(u.navDiff),
		NavChangedBytes: sumEntryBytes(u.navDiff),
		MapChangedCount: len(u.mapDiff),
		MapChangedBytes: sumEntryBytes(u.mapDiff),
		NavReady:        len(u.navDiff) > 0,
		MapReady:        len(u.mapDiff) > 0,
	}
	if u.man != nil {
		if u.man.Nav != nil {
			snap.NavRemote = u.man.Nav.Version
			snap.NavNotes = u.man.Nav.Notes
		}
		if u.man.Map != nil {
			snap.MapRemote = u.man.Map.Version
			snap.MapNotes = u.man.Map.Notes
		}
	}
	return snap
}
