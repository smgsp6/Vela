package sys

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCPUPercentAndSteal(t *testing.T) {
	t.Setenv("HOST_PROC", t.TempDir())
	cpuMu.Lock()
	oldTotal, oldIdle, oldSteal, oldDetail, oldGroups, oldValid := lastTotal, lastIdleAll, lastSteal, lastDetail, lastCPUGroups, hasLast
	hasLast = false
	cpuMu.Unlock()
	t.Cleanup(func() {
		cpuMu.Lock()
		defer cpuMu.Unlock()
		lastTotal, lastIdleAll, lastSteal, lastDetail, lastCPUGroups, hasLast = oldTotal, oldIdle, oldSteal, oldDetail, oldGroups, oldValid
	})

	write := func(line string) {
		t.Helper()
		if err := os.WriteFile(HostProc("stat"), []byte(line+"\n"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if filepath.Dir(HostProc("stat")) != os.Getenv("HOST_PROC") {
		t.Fatal("CPU fixture must use the temporary proc directory")
	}
	write("cpu 100 0 20 700 30 0 0 10 0 0\ncpu0 50 0 10 350 15 0 0 5\ncpu1 50 0 10 350 15 0 0 5")
	if _, steal, err := CPUPercentAndSteal(); err != nil || steal != nil {
		t.Fatalf("initial sample has no delta: steal=%v err=%v", steal, err)
	}
	write("cpu 120 0 20 755 35 0 0 30 0 0\ncpu0 60 0 10 365 20 0 0 25\ncpu1 60 0 10 390 15 0 0 5")
	busy, steal, detail, err := CPUPercentAndDetails()
	if err != nil || busy != 40 || steal == nil || *steal != 20 {
		t.Fatalf("expected busy 40%%, steal 20%%: busy=%v steal=%v err=%v", busy, steal, err)
	}
	if detail == nil || detail.User != 20 || detail.IOWait != 5 || detail.System != 0 {
		t.Fatalf("expected user 20%% and I/O wait 5%%: detail=%+v", detail)
	}
	if len(detail.Rows) != 2 || detail.Rows[0] != ([4]float64{0, 20, 40, 10}) || detail.Rows[1] != ([4]float64{0, 20, 0, 0}) {
		t.Fatalf("CPU group shares differ: %+v", detail.Rows)
	}
	write("cpu 10 0 2 70 1 0 0 1 0 0")
	if busy, steal, err := CPUPercentAndSteal(); err != nil || busy != 0 || steal != nil {
		t.Fatalf("counter reset cannot report host contention: busy=%v steal=%v err=%v", busy, steal, err)
	}
}
