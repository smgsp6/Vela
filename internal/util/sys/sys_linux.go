//go:build linux

package sys

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"sync"
	"syscall"
)

var SIGUSR1 = syscall.SIGUSR1

// countConnections returns the number of entries in a /proc/net/{tcp,udp}[6]
// file. Returns 0 if the file is absent (e.g. /proc/net/tcp6 when IPv6 is
// disabled) and excludes the column header line.
func countConnections(path string) (int, error) {
	f, err := os.Open(path)
	if os.IsNotExist(err) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	n := 0
	for sc.Scan() {
		n++
	}
	if err := sc.Err(); err != nil {
		return 0, err
	}
	if n > 0 {
		n-- // first line is the column header
	}
	return n, nil
}

// GetTCPCount returns the number of active TCP connections by reading
// /proc/net/tcp and /proc/net/tcp6 when available.
func GetTCPCount() (int, error) {
	root := HostProc()
	tcp4, err := countConnections(root + "/net/tcp")
	if err != nil {
		return 0, err
	}
	tcp6, err := countConnections(root + "/net/tcp6")
	if err != nil {
		return 0, err
	}
	return tcp4 + tcp6, nil
}

// GetUDPCount returns the number of active UDP connections by reading
// /proc/net/udp and /proc/net/udp6 when available.
func GetUDPCount() (int, error) {
	root := HostProc()
	udp4, err := countConnections(root + "/net/udp")
	if err != nil {
		return 0, err
	}
	udp6, err := countConnections(root + "/net/udp6")
	if err != nil {
		return 0, err
	}
	return udp4 + udp6, nil
}

// --- CPU Utilization (Linux native) ---

var (
	cpuMu         sync.Mutex
	lastTotal     uint64
	lastIdleAll   uint64
	lastSteal     uint64
	lastDetail    [3]uint64
	lastCPUGroups [2]cpuGroupSample
	hasLast       bool
)

// cpuGroupSample stores system, user, steal, I/O wait and total ticks.
type cpuGroupSample struct {
	cpus  int
	ticks [5]uint64
}

func readCPUGroups(reader *bufio.Reader) [2]cpuGroupSample {
	var groups [2]cpuGroupSample
	scanner := bufio.NewScanner(reader)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) == 0 || !strings.HasPrefix(fields[0], "cpu") {
			break
		}
		index, err := strconv.ParseUint(strings.TrimPrefix(fields[0], "cpu"), 10, 32)
		if err != nil || len(fields) < 9 {
			continue
		}
		var counters [8]uint64
		valid := true
		for i := range counters {
			counters[i], err = strconv.ParseUint(fields[i+1], 10, 64)
			if err != nil {
				valid = false
				break
			}
		}
		if !valid {
			continue
		}
		group := &groups[index%2]
		group.cpus++
		group.ticks[0] += counters[2] + counters[5] + counters[6]
		group.ticks[1] += counters[0] + counters[1]
		group.ticks[2] += counters[7]
		group.ticks[3] += counters[4]
		for _, value := range counters {
			group.ticks[4] += value
		}
	}
	return groups
}

func cpuGroupDetails(current, previous [2]cpuGroupSample) [][4]float64 {
	var rows [][4]float64
	for i, group := range current {
		old := previous[i]
		if group.cpus == 0 || group.cpus != old.cpus || group.ticks[4] <= old.ticks[4] {
			continue
		}
		total := group.ticks[4] - old.ticks[4]
		var row [4]float64
		for j := range row {
			if group.ticks[j] >= old.ticks[j] {
				row[j] = 100 * float64(group.ticks[j]-old.ticks[j]) / float64(total)
			}
		}
		if row[0]+row[1]+row[2]+row[3] <= 100.000001 {
			rows = append(rows, row)
		}
	}
	return rows
}

// CPUPercentRaw returns instantaneous total CPU utilization by reading
// /proc/stat. First call initializes and returns 0; subsequent calls return
// busy/total * 100. Uses HostProc so HOST_PROC overrides (containers) apply.
func CPUPercentRaw() (float64, error) {
	busy, _, err := CPUPercentAndSteal()
	return busy, err
}

// CPUPercentAndSteal reuses the same aggregate counters for both measurements.
func CPUPercentAndSteal() (float64, *float64, error) {
	busy, steal, _, err := CPUPercentAndDetails()
	return busy, steal, err
}

// CPUPercentAndDetails measures the aggregate CPU time shares from one sample.
func CPUPercentAndDetails() (float64, *float64, *CPUDetail, error) {
	cpuMu.Lock()
	defer cpuMu.Unlock()

	f, err := os.Open(HostProc("stat"))
	if err != nil {
		return 0, nil, nil, err
	}
	defer f.Close()

	rd := bufio.NewReader(f)
	line, err := rd.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return 0, nil, nil, err
	}
	// Expect: cpu  user nice system idle iowait irq softirq steal guest guest_nice
	fields := strings.Fields(line)
	if len(fields) < 5 || fields[0] != "cpu" {
		return 0, nil, nil, fmt.Errorf("unexpected /proc/stat format")
	}

	nums := make([]uint64, 0, len(fields)-1)
	for i := 1; i < len(fields); i++ {
		v, err := strconv.ParseUint(fields[i], 10, 64)
		if err != nil {
			break
		}
		nums = append(nums, v)
	}
	if len(nums) < 4 {
		return 0, nil, nil, fmt.Errorf("insufficient cpu fields")
	}
	stealAvailable := len(nums) >= 8
	for len(nums) < 8 {
		nums = append(nums, 0)
	}

	user, nice, system, idle := nums[0], nums[1], nums[2], nums[3]
	iowait, irq, softirq, steal := nums[4], nums[5], nums[6], nums[7]

	idleAll := idle + iowait
	nonIdle := user + nice + system + irq + softirq + steal
	total := idleAll + nonIdle

	previousTotal, previousIdle, previousSteal := lastTotal, lastIdleAll, lastSteal
	previousDetail := lastDetail
	previousGroups := lastCPUGroups
	lastDetail = [3]uint64{system + irq + softirq, user + nice, iowait}
	lastCPUGroups = readCPUGroups(rd)
	valid := hasLast && total > previousTotal && idleAll >= previousIdle && steal >= previousSteal
	lastTotal, lastIdleAll, lastSteal = total, idleAll, steal
	hasLast = true
	if !valid {
		return 0, nil, nil, nil
	}

	totalDelta := total - previousTotal
	idleDelta := idleAll - previousIdle
	if idleDelta > totalDelta {
		return 0, nil, nil, nil
	}
	busy := 100 * float64(totalDelta-idleDelta) / float64(totalDelta)
	if !stealAvailable || steal-previousSteal > totalDelta-idleDelta {
		return busy, nil, nil, nil
	}
	stealPercent := 100 * float64(steal-previousSteal) / float64(totalDelta)
	var detail *CPUDetail
	if lastDetail[0] >= previousDetail[0] && lastDetail[1] >= previousDetail[1] && lastDetail[2] >= previousDetail[2] &&
		lastDetail[0]-previousDetail[0]+lastDetail[1]-previousDetail[1]+lastDetail[2]-previousDetail[2] <= totalDelta {
		detail = &CPUDetail{
			System: 100 * float64(lastDetail[0]-previousDetail[0]) / float64(totalDelta),
			User:   100 * float64(lastDetail[1]-previousDetail[1]) / float64(totalDelta),
			IOWait: 100 * float64(lastDetail[2]-previousDetail[2]) / float64(totalDelta),
			Rows:   cpuGroupDetails(lastCPUGroups, previousGroups),
		}
	}
	return busy, &stealPercent, detail, nil
}
