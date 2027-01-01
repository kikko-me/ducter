//go:build unix

package views

import (
	"os"
	"syscall"
)

// mapFile is a file as memory, read only; nil when it can't be had.
func mapFile(at string) []byte {
	f, err := os.Open(at)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }() // the mapping keeps the file
	i, err := f.Stat()
	if err != nil || i.Size() < landPixHead || i.Size() > 1<<30 {
		return nil
	}
	b, err := syscall.Mmap(int(f.Fd()), 0, int(i.Size()), syscall.PROT_READ, syscall.MAP_PRIVATE)
	if err != nil {
		return nil
	}
	return b
}
