//go:build !unix

package views

import "os"

func mapFile(at string) []byte {
	b, _ := os.ReadFile(at)
	return b
}
