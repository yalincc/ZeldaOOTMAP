package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const guiVersion = "v1.2.1"
const onlineMapURL = "https://oot.yalin.site/"

type GuiConfig struct {
	Port              int    `json:"port"`
	SaveSyncAutoStart bool   `json:"saveSyncAutoStart"`
	AutoStart         bool   `json:"autoStart"`
	AutoOpenMap       bool   `json:"autoOpenMap"`
	SavePath          string `json:"savePath,omitempty"`
}

type GuiStatus struct {
	Version     string       `json:"version"`
	Running     bool         `json:"running"`
	SaveRunning bool         `json:"saveRunning"`
	Port        int          `json:"port"`
	LanURL      string       `json:"lanUrl"`
	LocalMap    string       `json:"localMap"`
	HasLocal    bool         `json:"hasLocalApp"`
	Pos         PosSnapshot  `json:"pos"`
	Save        SaveSnapshot `json:"save"`
	Logs        []string     `json:"logs"`
	Config      GuiConfig    `json:"config"`
}

type logRing struct {
	mu       sync.Mutex
	lines    []string
	lastMsg  string
	lastTime time.Time
}

func stripLogTime(s string) string {
	// log.Ltime 格式为 "15:04:05 ..."
	if len(s) > 9 && s[2] == ':' && s[5] == ':' && s[8] == ' ' {
		return s[9:]
	}
	return s
}

func (l *logRing) Write(p []byte) (int, error) {
	text := strings.TrimRight(string(p), "\r\n")
	if text == "" {
		return len(p), nil
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		body := stripLogTime(line)
		if body == l.lastMsg && now.Sub(l.lastTime) < 5*time.Second {
			continue
		}
		l.lastMsg = body
		l.lastTime = now
		l.lines = append(l.lines, line)
	}
	if len(l.lines) > 160 {
		l.lines = l.lines[len(l.lines)-160:]
	}
	return len(p), nil
}

func (l *logRing) Snapshot() []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := make([]string, len(l.lines))
	copy(out, l.lines)
	return out
}

func (l *logRing) Clear() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = nil
}

type App struct {
	ctx         context.Context
	mu          sync.Mutex
	workDir     string
	cfg         GuiConfig
	tracker     *Tracker
	saveWatcher *SaveWatcher
	updater     *Updater
	logs        *logRing
	running     bool
	saveRunning bool
	stopCh      chan struct{}
	port        int
	lanURL      string
	appDir      string
	serverReady bool
	openedOnce  bool
}

func NewApp() *App {
	exe, err := os.Executable()
	wd := "."
	if err == nil {
		wd = filepath.Dir(exe)
	}
	return &App{
		workDir: wd,
		logs:    &logRing{},
	}
}

func (a *App) configPath() string {
	return filepath.Join(a.workDir, "ootnavi-gui-config.json")
}

func (a *App) loadConfig() GuiConfig {
	// 默认：存档同步开启，实时定位关闭（需手动开启）
	cfg := GuiConfig{
		Port:              8766,
		SaveSyncAutoStart: true,
		AutoStart:         false,
		AutoOpenMap:       false,
	}
	if buf, err := os.ReadFile(a.configPath()); err == nil {
		var raw map[string]any
		_ = json.Unmarshal(buf, &raw)
		_ = json.Unmarshal(buf, &cfg)
		if _, ok := raw["saveSyncAutoStart"]; !ok {
			cfg.SaveSyncAutoStart = true
		}
	}
	if cfg.Port <= 0 {
		cfg.Port = 8766
	}
	return cfg
}

func (a *App) SaveConfig(cfg GuiConfig) string {
	a.mu.Lock()
	if cfg.Port <= 0 {
		cfg.Port = 8766
	}
	a.cfg = cfg
	buf, _ := json.MarshalIndent(cfg, "", "  ")
	_ = os.WriteFile(a.configPath(), buf, 0644)
	a.saveWatcher = NewSaveWatcher(cfg.SavePath)
	a.mu.Unlock()
	log.Printf("[ootnavi] 配置已保存（端口 %d）", cfg.Port)
	return "ok"
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	log.SetOutput(io.MultiWriter(a.logs))
	log.SetFlags(log.Ltime)

	a.cfg = a.loadConfig()
	a.tracker = NewTracker(false)
	a.saveWatcher = NewSaveWatcher(a.cfg.SavePath)
	a.updater = NewUpdater(a.workDir)
	a.appDir = findAppDir("")

	if a.appDir != "" {
		log.Printf("[ootnavi] 发现本地地图目录: %s", a.appDir)
	} else {
		log.Printf("[ootnavi] 未检测到同级 app/ 目录，将使用在线地图 %s", onlineMapURL)
	}

	port, lanURL, err := startServer(
		a.tracker,
		a.saveWatcher,
		a.cfg.Port,
		a.appDir,
		func() bool {
			a.mu.Lock()
			defer a.mu.Unlock()
			return a.running
		},
		func() bool {
			a.mu.Lock()
			defer a.mu.Unlock()
			return a.saveRunning
		},
	)
	if err != nil {
		log.Printf("[ootnavi] HTTP 服务启动失败: %v", err)
	} else {
		a.port = port
		a.lanURL = lanURL
		a.serverReady = true
		log.Printf("[ootnavi] 局域网服务已就绪: http://127.0.0.1:%d（/save 存档同步 · /pos 实时定位）", port)
		log.Printf("[ootnavi] 手机局域网地址: %s", lanURL)
	}

	if a.cfg.SaveSyncAutoStart {
		a.StartSaveSync()
	} else {
		log.Printf("[ootnavi] 存档同步当前未开启，可随时在界面中开启")
	}

	if a.cfg.AutoStart {
		a.StartTracking()
	} else {
		log.Printf("[ootnavi] 实时定位默认关闭（当前仅兼容 Longshot），需要时点击「开启定位」")
	}

	// 启动后延迟 2 秒后台静默检查一次更新（不阻塞界面）
	go func() {
		time.Sleep(2 * time.Second)
		if a.updater != nil {
			a.updater.Check()
		}
	}()
}

func (a *App) onShutdown(ctx context.Context) {
	a.StopTracking()
	if a.tracker != nil {
		a.tracker.Close()
	}
}

func (a *App) StartTracking() string {
	a.mu.Lock()
	if a.running {
		a.mu.Unlock()
		return "already"
	}
	a.running = true
	stopCh := make(chan struct{})
	a.stopCh = stopCh
	a.mu.Unlock()

	log.Printf("[ootnavi] 开始监听 longshot-game.exe / longshot.exe / hookshot.exe 进程...")
	go func() {
		tk := time.NewTicker(50 * time.Millisecond)
		defer tk.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-tk.C:
				a.tracker.Tick()
				if a.cfg.AutoOpenMap && !a.openedOnce {
					snap := a.tracker.Snapshot("")
					if snap.OK {
						a.openedOnce = true
						a.OpenMap()
					}
				}
			}
		}
	}()
	return "started"
}

func (a *App) StopTracking() string {
	a.mu.Lock()
	if !a.running {
		a.mu.Unlock()
		return "stopped"
	}
	a.running = false
	if a.stopCh != nil {
		close(a.stopCh)
		a.stopCh = nil
	}
	a.mu.Unlock()
	if a.tracker != nil {
		a.tracker.Close()
	}
	log.Printf("[ootnavi] 已暂停实时定位")
	return "stopped"
}

func (a *App) StartSaveSync() string {
	a.mu.Lock()
	if a.saveRunning {
		a.mu.Unlock()
		return "already"
	}
	a.saveRunning = true
	sw := a.saveWatcher
	a.mu.Unlock()
	log.Printf("[ootnavi] 存档自动同步已开启（独立运行，不受游戏更新影响）")
	if sw != nil {
		snap := sw.Snapshot()
		if snap.OK {
			log.Printf("[ootnavi] 已检测到存档: %s（gd32 %d / actor64 %d）", snap.Path, len(snap.GD32), len(snap.Actor64))
		}
	}
	return "started"
}

func (a *App) StopSaveSync() string {
	a.mu.Lock()
	if !a.saveRunning {
		a.mu.Unlock()
		return "stopped"
	}
	a.saveRunning = false
	a.mu.Unlock()
	log.Printf("[ootnavi] 已暂停存档自动同步")
	return "stopped"
}

func (a *App) PickSaveFile() string {
	if a.ctx == nil {
		return ""
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择 progress.sav 存档文件",
		Filters: []runtime.FileFilter{
			{DisplayName: "时之笛存档 (progress.sav)", Pattern: "*.sav"},
		},
	})
	if err != nil || strings.TrimSpace(path) == "" {
		return ""
	}
	a.mu.Lock()
	a.cfg.SavePath = path
	buf, _ := json.MarshalIndent(a.cfg, "", "  ")
	_ = os.WriteFile(a.configPath(), buf, 0644)
	a.saveWatcher = NewSaveWatcher(path)
	if !a.saveRunning {
		a.saveRunning = true
	}
	a.mu.Unlock()
	log.Printf("[ootnavi] 已指定存档路径: %s", path)
	return path
}

func (a *App) GetStatus() GuiStatus {
	a.mu.Lock()
	running := a.running
	saveRunning := a.saveRunning
	port := a.port
	lanURL := a.lanURL
	hasLocal := a.appDir != ""
	cfg := a.cfg
	sw := a.saveWatcher
	a.mu.Unlock()

	localMap := onlineMapURL
	if hasLocal && port > 0 {
		if running {
			localMap = fmt.Sprintf("http://127.0.0.1:%d/oot/?follow=1", port)
		} else {
			localMap = fmt.Sprintf("http://127.0.0.1:%d/oot/", port)
		}
	}

	var pos PosSnapshot
	if running && a.tracker != nil {
		pos = a.tracker.Snapshot(lanURL)
	} else {
		pos = PosSnapshot{OK: false, App: "ootnavi", Source: "已关闭", LanURL: lanURL}
	}
	var sav SaveSnapshot
	if saveRunning && sw != nil {
		sav = sw.Snapshot()
	} else {
		sav = SaveSnapshot{OK: false, Error: "存档同步已暂停"}
	}

	return GuiStatus{
		Version:     guiVersion,
		Running:     running,
		SaveRunning: saveRunning,
		Port:        port,
		LanURL:      lanURL,
		LocalMap:    localMap,
		HasLocal:    hasLocal,
		Pos:         pos,
		Save:        sav,
		Logs:        a.logs.Snapshot(),
		Config:      cfg,
	}
}

func (a *App) OpenMap() {
	url := onlineMapURL
	a.mu.Lock()
	running := a.running
	port := a.port
	appDir := a.appDir
	a.mu.Unlock()
	if appDir != "" && port > 0 {
		if running {
			url = fmt.Sprintf("http://127.0.0.1:%d/oot/?follow=1", port)
		} else {
			url = fmt.Sprintf("http://127.0.0.1:%d/oot/", port)
		}
	}
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func (a *App) OpenOnlineMap() {
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", onlineMapURL).Start()
}

func (a *App) OpenURL(u string) {
	if strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://") {
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
	}
}

func (a *App) CheckUpdate() UpdateSnapshot {
	if a.updater == nil {
		return UpdateSnapshot{Phase: "error", ErrMsg: "更新模块未初始化"}
	}
	return a.updater.Check()
}

func (a *App) StartUpdate(kind string) string {
	if a.updater == nil {
		return "not ready"
	}
	return a.updater.StartUpdate(kind)
}

func (a *App) GetUpdateStatus() UpdateSnapshot {
	if a.updater == nil {
		return UpdateSnapshot{Phase: "idle"}
	}
	snap := a.updater.Snapshot()
	// 若刚完成离线地图首次安装，动态刷新 appDir 状态供「打开地图」使用
	if snap.MapInstalled {
		a.mu.Lock()
		if a.appDir == "" {
			if found := findAppDir(""); found != "" {
				a.appDir = found
			}
		}
		a.mu.Unlock()
	}
	return snap
}

func (a *App) ClearLogs() {
	a.logs.Clear()
}

func (a *App) SetZoom(zoom float64) {
	if a.ctx == nil {
		return
	}
	if zoom < 0.9 {
		zoom = 1.0
	}
	if zoom > 1.6 {
		zoom = 1.5
	}
	w := int(520*zoom + 0.5)
	h := int(375*zoom + 0.5)
	runtime.WindowSetMinSize(a.ctx, w, h)
	runtime.WindowSetSize(a.ctx, w, h)
}

func (a *App) OpenSaveDir() string {
	a.mu.Lock()
	sw := a.saveWatcher
	cfgPath := a.cfg.SavePath
	a.mu.Unlock()

	target := strings.TrimSpace(cfgPath)
	if target == "" && sw != nil {
		snap := sw.Snapshot()
		target = snap.Path
	}
	if target == "" {
		return "no_save"
	}
	if st, err := os.Stat(target); err == nil {
		if st.IsDir() {
			_ = exec.Command("explorer", target).Start()
		} else {
			_ = exec.Command("explorer", "/select,", target).Start()
		}
		return "ok"
	}
	dir := filepath.Dir(target)
	if _, err := os.Stat(dir); err == nil {
		_ = exec.Command("explorer", dir).Start()
		return "ok"
	}
	return "not_found"
}

func (a *App) RefreshSave() SaveSnapshot {
	a.mu.Lock()
	sw := a.saveWatcher
	saveRunning := a.saveRunning
	a.mu.Unlock()
	if !saveRunning {
		a.StartSaveSync()
	}
	if sw == nil {
		return SaveSnapshot{OK: false, Error: "未初始化"}
	}
	return sw.Snapshot()
}

func (a *App) MinimizeWindow() {
	if a.ctx != nil {
		runtime.WindowMinimise(a.ctx)
	}
}

func (a *App) CloseWindow() {
	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
}
