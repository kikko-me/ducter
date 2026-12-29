package voice

import (
	"runtime"
	"testing"

	"github.com/ebitengine/purego/objc"
)

// Use Foundation objects only. No microphone or Speech permission needed.
func TestRecognitionTaskLifetime(t *testing.T) {
	for _, path := range []string{"cancel", "error", "stop", "timeout", "early error"} {
		t.Run(path, func(t *testing.T) {
			runtime.LockOSThread()
			defer runtime.UnlockOSThread()
			if err := load(); err != nil {
				t.Fatal(err)
			}
			p := pool()
			defer p.Send(sel("drain"))

			// Check lifetime without messaging a possibly deallocated object.
			weak := cls("NSHashTable").Send(sel("weakObjectsHashTable"))
			alive := func() bool {
				p := pool()
				defer p.Send(sel("drain"))
				return weak.Send(sel("anyObject")) != 0
			}
			var finals, failures int
			l := &listening{h: Hearing{
				Final: func(string) { finals++ },
				Error: func(string) { failures++ },
			}}
			s := &System{run: l}
			// A non-nil error ends recognition, possibly before Start returns.
			err := cls("NSError").Send(sel("errorWithDomain:code:userInfo:"), nsstr("test"), 1, objc.ID(0))
			if path == "early error" {
				l.result(0, err)
			}
			// Like the recognizer, return an autoreleased task. NSOperation
			// understands cancel, so the real cancellation path can run.
			start := pool()
			task := cls("NSOperation").Send(sel("new")).Send(sel("autorelease"))
			weak.Send(sel("addObject:"), task)
			l.setTask(task)
			start.Send(sel("drain"))
			if path != "early error" && !alive() {
				t.Fatal("task released before the user ended the talk")
			}

			wantFinal, wantError := 0, 0
			switch path {
			case "cancel":
				s.Cancel()
			case "error", "early error":
				l.result(0, err)
				wantError = 1
			case "stop", "timeout":
				s.Stop()
				if path == "stop" {
					l.result(0, err) // after Stop, keep the last words
				}
				l.cancel() // run the timeout without waiting two seconds
				wantFinal = 1
			}
			if alive() {
				t.Fatal("task retained after recognition ended")
			}
			// Ending a hands-free talk after its task finished used to crash.
			s.Cancel()
			l.result(0, err)
			if finals != wantFinal || failures != wantError {
				t.Errorf("finals = %d, errors = %d, want %d, %d", finals, failures, wantFinal, wantError)
			}
		})
	}
}
