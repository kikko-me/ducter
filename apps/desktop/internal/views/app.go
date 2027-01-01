// Package views builds Ducter's three zoom levels in MyGo native UI: the
// conversation (default), On hand, and an opened task. Everything reads
// tokens from theme and copy from i18n.
package views

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/lang"
	"github.com/wey-gu/ducter/apps/desktop/internal/lastscreen"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
	"github.com/wey-gu/ducter/apps/desktop/internal/voice"
)

// Route is the zoom level shown.
type Route int

const (
	RouteConversation Route = iota
	RouteOnHand
	RouteTask
	// RouteDevices is 你的设备 / Your devices.
	RouteDevices
	// RoutePartner is Settings › 伙伴 / Partner (D150; its own page in D71).
	RoutePartner
	// RouteSettings is 设置 / Settings: one place for everything you can
	// set, a rail of tabs (D150).
	RouteSettings
	// RoutePast is 做过的事 / Past tasks (D285, past.go).
	RoutePast
	// RouteDid is 替你做过的 / Done for you (D300, did.go).
	RouteDid
	// RouteApps is 你的小应用 / Your apps (D410, apps_shelf.go).
	RouteApps
)

// Updater runs a function on the UI thread and draws a frame
// (mygo.Window.Update); nil in tests, where work runs inline.
type Updater interface{ Update(func()) }

type pendingMsg struct {
	clientID, text string
	// atts (D206): the pictures going with it; sent once they're all up.
	atts []*attach
	sent bool
	// reply (D236): the one message it answers.
	reply *replyTo
	// refs (D534): what its words refer to with @ or /.
	refs []protocol.Ref
	// quotes (D737): the parts of earlier messages it quotes, with their notes.
	quotes []quoteDraft
	// spoken (D876): said aloud in a hands-free talk.
	spoken bool
}

// App is the window's state.
type App struct {
	laterBy func(work, done func()) // a test's own way of doing things behind the page (media.go later)
	// richOpen (D1010): the task folds opened on this device, by message, block and label; nothing is sent.
	richOpen map[string]bool
	// aheadOwed (D1068): the likely tasks' newest windows are to be fetched ahead.
	aheadOwed, aheadInTests bool
	standInAsked            bool            // D967: the standin frame asked for since the last welcome
	standInWhyOpen          map[string]bool // D967: 为什么 opened under an answer given for them, by decision
	// saidHere (D866, setsaid.go): the messages this Mac sent and the device
	// lines it changed by itself, for a device's own setting said in the chat.
	saidHere saidHere
	// railSeen is the Settings tab last brought into the rail's view, where it stood and how tall the rail was
	// (settings.go railShow); railBox is how tall it is.
	railSeen struct {
		tab string
		at  int
		box float32
	}
	railBox float32
	// railScroll is where the Settings rail's tabs are scrolled (D851: their edges fade
	// where more tabs are out of view, so a tab never runs cut under the version).
	railScroll ui.ScrollState
	// figs, when set (tests), collects every figure a frame draws and whom
	// it stands for (D568, speaker.go).
	figs *[]drawnFig
	// mnState (D534): the composers' @ and / (mentions.go).
	mnState *mentionsState
	// ctlAvail is the width a row's control may take while it is built
	// (wordsThenControl, last frame's); 0 outside a row (D468).
	ctlAvail float32
	// ctlKeep: the next choices stand on one line and never shrink (D1056: a toolbar's
	// segmented switch; the row around it gives way instead).
	ctlKeep bool
	// ctlRow is that control's own row while it is built: a choice that
	// stacks takes the row's whole width under the words (D468).
	ctlRow *ui.Element
	S      *store.Store
	T      *theme.Tokens
	L      *i18n.Strings
	// Send sends a client frame; nil drops it (tests may set it).
	Send func(frame any) error
	// D1285: the task whose changes are on the screen, this frame and the one before.
	changesNow, changesWas string
	// actBook (D715, tapnow): the taps that sent an action and await its outcome, by key
	// (actions.go). Nil until the first tap.
	actBook map[string]*actState
	// meets is which thing carries each first-time line here (D451).
	meets firstMeets
	// memSent is the Mem installs and updates this window asked for, and when (D552: "device:harness").
	memSent map[string]time.Time
	// peerSpoken and peerOrigin (D470): the request lines the partner's next words say, and the
	// message each stands over.
	peerSpoken map[int64]bool
	peerOrigin map[int64]*protocol.BridgeMsg
	// Win schedules work from other goroutines.
	Win Updater
	// OpenAppWindow (D405) opens one of the person's apps in its own window
	// (main.go: a web view on the app's own scheme); nil records it only.
	OpenAppWindow func(id, name string)
	// PageView (#395) makes the web view an HTML file is read in, as the
	// page it is (pagewindow.go: someone else's page on its own scheme,
	// sandboxed, its links opened in the browser), the func that hands it
	// the file's bytes when they come (D920: the web view
	// starts while they are fetched; nil: none came), and the func that
	// lets it go; nil, or no web view made, shows its source.
	PageView func() (ui.NativeWebView, func(html []byte), func())
	// Dock (D562) is this Mac's apps kept in the Dock (main.go); docked the
	// ids kept there, read again after a change.
	Dock   AppDock
	docked map[string]bool
	// ShowMain (D407) brings the main window forward (an app's 看草稿 opens
	// the draft sheet there); nil in tests.
	ShowMain func()
	// Float (D438) is the mini window's hands (main.go); float its state.
	Float FloatHands
	float floatState
	// FloatKeyTaken (D446): another app holds the mini window's shortcut;
	// its menu items say so (FloatMenu) and are the way to it.
	FloatKeyTaken bool
	openedApp     string
	bridge        *AppBridge
	// shelf is 你的小应用 / Your apps (D410, apps_shelf.go); appWins the apps
	// open in their own windows (appwin.go).
	shelf   shelfState
	appWins map[string]*AppWin
	wantAsk string // the app whose window opens with its edit box ready
	// restoring are the deleted apps whose 撤销 went out (D410).
	restoring map[string]bool
	// Now is the clock, time.Now unless a test sets it.
	Now func() time.Time
	// Local is what the client knows about this Mac (first-run hints,
	// whether the first result was celebrated); in memory unless set.
	Local *hints.Local
	// DraftsDir is the app's own folder where the unsent composers are kept
	// (#378, composer_kept.go); empty: in memory only. RestoreDrafts reads it.
	DraftsDir string
	// LastScreen is what the window last showed, drawn until the home answers (D1172); nil keeps none.
	LastScreen *lastscreen.Keeper
	// fromKept: what is drawn is the last screen, until the first replay after it is in.
	fromKept bool
	// FiguresDir is where the frames of the partners' own figures are kept
	// between launches (#374, figkept.go); empty: fetched every time.
	FiguresDir string
	// dk is what composer_kept.go last kept, and what waits to be.
	dk draftKeep

	Status client.Status
	// Media is the app's hands for pictures (D206): the picker, the
	// pasteboard, the home's address; nil hides adding pictures.
	Media MediaHands
	land  landState // D1288: All tasks as a map (land.go)
	media mediaState
	// figs is the home's figure folders as fetched (#374, customfigs.go).
	figFolders figState
	// Voice and Speaker are this Mac's own speech engines (D305): hold to
	// talk and Read aloud; nil says voice isn't available here.
	Voice   voice.Recognizer
	Speaker voice.Speaker
	// PreferredLocales are macOS's preferred languages, for the locale a
	// recognizer or a voice is asked for (voice.SpeechLocale).
	PreferredLocales []string
	vox              voiceState
	hf               talkState // D442: 放手说 / Talk hands-free
	// IMessage is this Mac's iMessage bridge (D277); nil hides it.
	IMessage IMessageBridge
	imessage imessageState
	// fileView is the file viewer while open (D239); fileToast and copyText
	// a line or a copy it hands to the next frame.
	fileView            *fileViewState
	fileToast, copyText string
	memKeep             map[string]*memKeepNow // D566: a file's Save to Nowledge Mem under way, or why it wasn't kept
	// copied is the copy button that copied last (D492), for 已拷贝 in place.
	copied copiedState
	// devicesAsked: the where line (D157) asked for devices once on its own.
	devicesAsked bool
	// bridgeHere: 改由这台收 / 只留这台 was tapped once and asks in place (D324).
	bridgeHere bool
	// D295: memAsk is the noted line whose 忘掉 asks in place; memDetails
	// shows the raw facts behind 详情.
	memAsk     int64
	memDetails bool
	// D646: a refusal's identity and who to ask in Mem, behind 详情 on Agent messaging.
	peersFact bool
	// D669 (#4): the stuck mailbox's Mem code, behind 详情.
	peersStuckFact bool
	// peersAsked (D332): 和你的其他 agent 通信 was opened from the Partner page's
	// one line, so the rail lists it for now.
	peersAsked bool
	// peersRailed (D408): the rail has listed 和你的其他 agent 通信 this
	// session, so it keeps it: a tab leaving moves every tab under it up,
	// and a click meant for 在哪儿运行 lands on 关于.
	peersRailed bool
	// restartClicked (D408): when the person last pressed Restart to update
	// here (Settings' button, a device card's 更新): only a restart that
	// fails within restartOwn of it opens Updates and about to say why.
	restartClicked time.Time
	// D321: Settings › 记忆's own state (memory_pane.go).
	memPage memPageState
	// bridgeLink: the connect link being pasted on the row (D225); never kept.
	bridgeLink string
	// memReSign: Memory's 重新登录 was tapped, so the link field shows in place (D375).
	memReSign bool
	// D664: the one Nowledge Mem setup (memsetup.go): its steps opened once all are done, a look
	// again under way (since memLookedAt, until the settings frame after memLookFrom), the window's
	// last active state as the setup saw it, and the step a 再看一次 was tapped on.
	memSetupOpen   bool
	memChecking    bool
	memLookedAt    time.Time
	memLookFrom    int
	memSetupActive bool
	// D816: the offer of a Mem sign-in link just copied (memclip.go); never the link itself.
	memClip      memClipState
	memTriedStep string
	// D705 (issue 284): the personal place whose choice row was tapped, checked until the
	// home's settings frame (or the setup's wait) answers.
	memPicked string
	// D755 (D705 (4)): the done place step's 换个地方 is open, showing the other places.
	memSpaceOpen bool
	StatusErr    string
	// Failed is set once a connection attempt failed, and cleared by a
	// welcome: until the first welcome it shows the first-run screen.
	Failed bool
	// URL is the server dialed, for the first-run screen.
	URL string
	// RetryNow cuts the reconnect wait short; NextAttempt says when the
	// next one starts. Nil in tests.
	RetryNow    func()
	NextAttempt func() time.Time
	// Pair trades a pairing code for a device token at an address (an
	// http(s) base), saves it, and points the client there. Nil hides the
	// "my Ducter is on another machine" path.
	Pair func(base, code string) error
	// Unauthorized is set only when the home said, signed, that this device
	// is disconnected there or unknown to it (D520; Linked): the connect
	// card shows, with a line. A welcome clears it.
	Unauthorized bool
	// goneWhy is the home's reason ("revoked", "unknown"); downAt when the
	// link was lost (zero while up); linkTry when the last try began.
	goneWhy         string
	downAt, linkTry time.Time
	// restartAt: when the home last said it is restarting (D1057); a welcome clears it.
	restartAt time.Time
	conn      connectState
	// ClientOnly: this app is a window onto a Ducter elsewhere and never runs
	// one (D1162: the Windows app).
	ClientOnly bool
	// UseLocal forgets the connection to another computer and starts the
	// app again on this Mac's own Ducter (set by main).
	UseLocal func()
	// ReadClipboard is the clipboard's text, for a pair link copied before
	// the connect card opened (set by main).
	ReadClipboard func() string
	// MacWorker is "Let this Mac do tasks for <home>" (D155): set by main
	// when the app runs as Ducter.app; nil hides it. ThisComputer is this
	// Mac's name (its Computer Name, D310), how its devices are found on a
	// home; ThisHost its host name without a domain, what devices paired
	// before D310 call it.
	MacWorker    MacWorker
	ThisComputer string
	ThisHost     string
	work         workState
	// hereBackend is this Mac's own Ducter after the app switched to one on
	// another computer; askStopHere asks once whether to stop it.
	hereBackend   Backend
	askStopHere   bool
	askStopUnused bool
	// LocalHome is the Ducter an earlier first run left running on this Mac
	// when this window now talks to one elsewhere (issue #303). Nil when
	// there is nothing local to stop. It never starts one.
	LocalHome LocalHome
	// Move is what main does for a move to another computer, or here from one (D1211, mv.go).
	Move MoveHands
	mv   moveState
	// Backup is the home's backup door (D1212, backup.go).
	Backup BackupDoor
	bk     backupState
	// Backend is the Ducter this app runs itself (Ducter.app); nil when
	// the window only connects.
	Backend Backend
	setup   setupState
	// OnResting is told when Ducter is stopped on purpose or woken (the
	// app menu's item follows it).
	OnResting func(resting bool)

	Route     Route
	TaskID    string
	columnsOn bool      // a group's layout is drawn this frame
	ctlBar    bool      // D1092: a segmented choice standing in the window's bar
	dsk       deskState // D1092, D1154: groups as layouts

	// nav is the last move between pages, for its motion (D290).
	nav navState

	draft      string
	pending    []pendingMsg
	nextClient int
	list       ui.ListState
	taskDrafts map[string]string
	// D325: the held message being changed in place over a task's composer.
	heldEditing *heldEdit
	// D521: background jobs asked to stop ("task|job"), and a stop its agent refused, by task.
	bgStopping map[string]bool
	bgRefused  map[string]time.Time
	// D813: the subagent whose own conversation is open, by task; what was read of each.
	agentOpen  map[string]string
	agentConvs map[string]*agentConv
	heldFocus  bool
	replyOpen  map[string]bool
	// D722: the backstory timeline's open and middle-expanded cards, and the subject lens.
	bkOpen map[string]bool
	bkAll  map[string]bool
	lens   *lensState
	// the row above the one being drawn (the backstory's quiet rule); 0 where the surface isn't
	// the conversation.
	bkPrevSeq int64
	// decideSent are the decisions this window answered, oldest first, so a
	// refusal can put the right card back (the error frame names no decision).
	decideSent []string
	// D382: the asks whose 晚点再问我 / Ask me later times are open, and a
	// time being picked.
	laterOpen  map[string]bool
	laterPick  map[string]*laterPick
	replyDraft map[string]string
	// D1077: a form's values while it is filled, and what this window sent until the home answers.
	formDraft map[string]map[string]any
	formSent  map[string]map[string]any
	diffs     map[string]*diffPane
	// D214: the opened task's workbench (workbench.go).
	bench benchState
	// the list of the task that is open (pieces.go).
	pieces piecesState
	// D142: a folder task's list was asked for (throttle), and an undo
	// that came back asking to confirm (what would be lost).
	folderAsked   map[string]int // 1: asked; 2: asked, and ask again on the answer
	folderConfirm map[string]*protocol.UndoConfirm
	taskLists     map[string]*ui.ListState
	md, mdTask    markdown.Options
	// D599: an ask's words as Markdown, by size and weight; a code clicked in them, to copy.
	askMd     map[askOptKey]*markdown.Options
	askCopy   string
	mdHan     markdown.Options    // D1167: the partner's words when they hold Chinese
	mdTaskHan markdown.Options    // D268: the task's words when they hold Chinese
	mdSaid    [2]markdown.Options // D1221: an Auto's words on its page; [1] when they hold Chinese
	// tp is the opened task's page (D271): its transcript made once per
	// change of its events, the locator's state, the turn being drawn.
	tpage taskPage
	// answering is the question the keyboard is on (D1276, askrun.go).
	answering askRun
	// asksAt is where questions stand in the window (D1291, askplace.go).
	asksAt askPlaces
	// foldNow is the question whose card is being drawn said short or opened whole (D1292, askfold.go).
	foldNow struct {
		id   string
		f    askFold
		open func()
		go_  string // what the Go being drawn says, for a card whose own press sends it (a form)
	}
	// naming is the opened task whose name is being typed under its head (D1276).
	naming, nameDraft string
	mdLang            i18n.Lang // the language md's themes were made for
	// pressAll draws every button as pressed: the button specimen's
	// pressed row (tests only).
	pressAll bool
	// chipOwner is the entry that shows each task's chip.
	chipOwner map[string]int64
	// cardsStay: messages still showing a card that moved on, for the reader
	// looking at it (D1266, cardsstay.go); cardsShown is what each showed in
	// the last frame, and cardsAt where its row stood then.
	cardsStay, cardsShown map[int64][]protocol.SubjectCard
	cardsAt               map[int64]int
	// join: the row being drawn stacks its first bubble on the one before (D129).
	join    bool
	uiTheme *ui.Theme
	// menuTheme is the clay menu's theme, made from menuThemeOf (menu.go).
	menuTheme, menuThemeOf *ui.Theme
	// appear is the window's light or dark and the move between them (D302).
	appear appearanceState
	// ApplyAppearance tells macOS the appearance chosen in Settings
	// ("system", "light", "dark"; main.go: mygo.Theme.SetSource).
	ApplyAppearance func(string)
	// ApplyMenuBar shows or takes away the menu bar extra (D306; main.go).
	ApplyMenuBar func(on bool)
	// readSent is the last seq a read frame covered; unreadAt is when the
	// conversation first showed something unread to the user.
	readSent int64
	unreadAt time.Time
	// open says which disclosures of an opened task are open:
	// "changes:<id>", "file:<id>:<name>", "details:<id>", "fold:<id>:<seq>".
	open map[string]bool
	// D224: updAllAsked: this window tapped 全部更新 and waits for its plan's
	// id (updAllMine); updAllRestarted: the plan this app restarted for.
	updAllAsked     bool
	updAllMine      string
	updAllRestarted string
	// firstFrame is when the header was first drawn while connecting
	// (D262: the connecting line waits connectQuiet).
	firstFrame time.Time
	// livingNewest is, per living line, the newest living message with it.
	livingNewest map[string]int64
	// resultShown marks the tasks whose result the partner gave.
	resultShown map[string]bool
	// livingAway remembers, per living message, whether it came while
	// the user was away.
	livingAway map[int64]bool
	// headRows are the rows that stood first while older messages could
	// still come (D509, older.go): they keep the look they had there.
	headRows map[int64]bool
	// fl is the conversation's place (D254, follow.go).
	fl follow
	// sw is the partner switch (D541, partner_switch.go): the conversations held aside.
	sw partnerSwitch
	// forgotten are the Noted lines forgotten from a message's Details.
	forgotten map[int64]bool
	// recall is the 想起了 line's card and 这周记下的 (D304, recall.go).
	recall recallState
	// memTalkJustOn (D822) is the 想起了 line the offer was answered with 打开 under, here.
	memTalkJustOn int64
	// shadow is the week's review of what it noticed and didn't say (D674, shadow.go).
	shadow shadowState
	// thinkingSince is when this app sent the message it waits on (the
	// presence row's clock before the partner names a step, D104).
	thinkingSince time.Time
	// aliveShown is each waiting line on screen and since when, for its
	// dwell; aliveActiveAt is when the window was last the active one, for
	// the figure's rest (D425, alive.go).
	aliveShown    map[string]aliveShown
	aliveActiveAt time.Time
	// LocaleFixed keeps the language as given (DUCTER_LOCALE); otherwise
	// it follows the user's first message (localeSet once it did).
	LocaleFixed bool
	localeSet   bool
	// talk caches the conversation's language (talkLang, D292).
	talk talkCache
	// focusComposer asks the shown composer to take the keyboard.
	focusComposer bool
	// D298: the pasted-key card (firstwords.go).
	kp keyPaste
	// firstHow (D327): the offers whose how-I-know is open, by message and start.
	firstHow map[string]bool
	// rp is replying to one message (D236, reply.go).
	rp replyState
	// qs (D737): 引用 / Quote, the parts quoted into the conversation's composer.
	qs quoteState
	// taskPoints (D706, #294 Phase 3): the pins pointed at in a task's pages
	// (the Browser page's live view), waiting in its composer.
	taskPoints map[string][]protocol.AppPoint
	// lines (D1160): the lines of their files quoted into the tasks' composers.
	lines           linesState
	edits           editsState // D1285: 直接改, lines of a task's change typed in place
	lineNoteFocused bool
	// An Auto's page asked ahead while the pointer rested on its row, and when (prefetchKeep).
	keepAhead map[string]time.Time
	// D1036: the sidebar and group changes shown ahead of the home (ahead.go), and the home's
	// own sidebar and groups from the On hand they are laid over.
	ahead       []aheadOp
	aheadSeq    int
	aheadBase   *protocol.OnHand
	homeSidebar *protocol.SidebarView
	homeGroups  []protocol.TaskGroup
	// doneAt is when a task last came back done (the done glow).
	doneAt time.Time
	// historyAsked marks the tasks whose stream was asked for.
	historyAsked map[string]bool
	// outbox holds what the user chose before the server was there.
	// Messages (to the partner or a task) don't go in it: they stay in
	// pending / the task's Sends until echoed, and are (re)sent from there
	// after each welcome (the server dedupes them by clientId).
	outbox []any
	// actSent are the merge / open_pr frames sent on this socket and not
	// yet answered (task -> action); inDoubt are those of the socket that
	// went away, settled from the Log once the replay is in (on_hand).
	actSent map[string]string
	inDoubt map[string]string
	// firstDone is the first result ever on this Mac, while it's shown.
	firstDone *firstResult
	// held is a message held back because it looks like a key.
	held *heldSend
	// dropped is the task just dropped, undoable until undoUntil.
	dropped   string
	undoUntil time.Time
	// ending (D602) is the task whose 结束任务 asks in place under its head.
	ending string
	// dev is Your devices and abilities' own state.
	dev devicesState
	// about is a device card's 关于这台 / About this computer: the rule being changed or added (D538).
	about aboutState
	// Desktop is the window app's hands on macOS (focus, notifications);
	// nil in tests that don't need it.
	Desktop Desktop
	// asks are the gentle one-time offers after a result; web is 上网's
	// setup on this Mac.
	asks askState
	web  webSetupState
	// D151: the live view's bitmap and acks, a line to say once it closed, and the window size it asks for.
	live       liveState
	liveNote   string
	pu         phoneUseState      // D217: Ducter's phone
	lend       lendState          // D347: 加一台做事的电脑 / Add a computer for tasks
	ag         agentSetupState    // D363: putting agents on a device, signing them in
	wm         workerMemState     // D366: Nowledge Mem on a computer for tasks
	wr         workerRecordsState // D377: the person's own agents' records on a computer for tasks
	cu         computerUseState   // D235: 用电脑
	sites      sitesState
	exit       exitState                    // D840: 出口 / Exit forms, and when each card was asked
	af         autofillState                // D191: 设置 › 密码和银行卡
	chats      chatsState                   // D276: 设置 › 聊天软件
	ghr        ghRows                       // D1145: each computer's GitHub sign-in, on its card
	todos      todosState                   // D341: 设置 › 待办来源, and New task's pick
	library    libraryState                 // D847: 账号's three source tiles
	pile       pileState                    // D359: the pile's sheet
	ho         handState                    // D385: 交给{name}, the hand-over sheet (handover.go)
	sets       map[string]map[string]bool   // D385: a set card's ticks, by set
	planNotes  map[string]map[string]string // D385: a plan card's 给这个的话…, by decision then part
	planReply  map[string]*string           // D385: a plan card's 回复… draft, by decision
	planJump   int64                        // D385: 看方案: the plan card's seq to find in the conversation
	door       doorState                    // D535: the last item a needs-you count opened, and the one being found
	draftJump  string                       // D403: 看草稿: the find to find in the conversation
	rv         reviewState                  // D385: 一起过目 / Review together's sheet
	pins       pinsState                    // D381: 置顶 / Pinned's sheet (pins.go)
	winW, winH float32
	slid       map[string]float32 // D244: a sliding pane's width when open (onhandrail.go)
	// partner and settings are the Partner page's and Settings' own state.
	partner  partnerState
	partners partnersUI // D309
	rail     railUI     // D517: the list of partners' own motion and held numbers
	// cal is the calendar screens' own memory (D222).
	cal      calUI
	phone    phoneState // D193: the phone card, the sign-in, a call's cards
	own      ownState   // D218: the own-number card
	settings settingsState
	// sf is 找设置 / Find a setting (D663): the rail's words, the found rows, a landing.
	sf sfState
	// imports is 设置 › 导入 / Import (D655): its open cards and the last answer.
	imports importsState
	// themes is 设置 › 外观和声音 / Look and sound and 插件 / Plugins (D673).
	themes themeState
	// market is 插件 / Plugins as a marketplace (D678, D677 part 4): the segment, installs, a try.
	market marketState
	// title is the title moment's own state (D87); PlayTitle starts its
	// sound (nil: silent, as in tests).
	title     titleState
	PlayTitle func() TitleSound
	// lo is what the partner thinks with and who does the tasks (D89).
	lo loadoutState
	// nt is 开一个任务 / New task's card (D128); back is where Esc goes from
	// a task opened by it or by `ducter open`.
	nt newTaskState
	// addf is On hand's 添加文件夹 / Add a folder sheet (D455).
	addf addFolderState
	// D472: a can't-start fix sent a moment ago (one tap is one start), and
	// whose 看看为什么 is open.
	cantSent map[string]time.Time
	cantOpen map[string]bool
	back     *returnTo
	// oh is On hand's list state (D216): the row the keys are on, Find, the switcher.
	oh onHandState
	// SystemLang is macOS's language, for Settings' "follow the system";
	// OnLanguage is told when the window's language changes (the menus).
	SystemLang i18n.Lang
	OnLanguage func(*i18n.Strings)
	// Version and Commit are this build's (Settings › About).
	Version, Commit string
	// Updates is the app's updater (D72); nil hides Updates (this copy
	// doesn't update itself). RestartToUpdate quits so a ready update
	// goes in; Quit quits the app (after Remove Ducter).
	Updates         Updates
	RestartToUpdate func()
	// AgentUpdating names the AI agents a Ducter on this Mac is updating
	// now (D227, update.AgentUpdating): no restart for the plan meanwhile.
	AgentUpdating func() []string
	// PuttingIn: Restart to update is under way; the window says so
	// until it goes away.
	PuttingIn     bool
	installedSaid bool
	// toastAt is where this frame's place said its toasts go (D527, toasts.go).
	toastAt toastPlace
	Quit    func()
	// ReportProblem collects diagnostics to attach (Help › Report a
	// problem…); nil opens a new issue instead.
	ReportProblem func()
	// OpenExternal opens a link when no Backend does (a window connected
	// to a Ducter elsewhere); nil in tests.
	OpenExternal func(url string) error
	// PickFolder asks macOS for a folder (D186: it becomes a project);
	// "" when the person cancels. nil hides 加一个文件夹….
	PickFolder func(title, button string) (string, error)
	// Editors are the code editors on this Mac and Terminals its terminals
	// (D201), each the one used last first; OpenFolder opens a task's
	// working copy here: "finder" shows it in Finder, "terminal" opens
	// Terminal there, else an Editor's App opens it (D198). nil hides
	// 打开 / Open.
	Editors    []Editor
	Terminals  []Editor
	OpenFolder func(with, path string) error
	// OpenCommand (D1161) opens this Mac's Terminal on one line, by the person's own tap.
	OpenCommand func(line string) error
	// What this home can do that an older one can't (welcome.can), once one has said hello.
	homeCan     []string
	openedSaid  bool // D1280: the home knows Tasks is open (causes.go)
	homeSaid    bool
	terminalAsk string // the task whose 在你的终端里接着做 / Continue in your terminal is asked
	copiedAt    time.Time
	openFailed  string
	// D220: 工作副本 / Working copy: its panel open, and when its path was copied.
	infoOpen bool
	// says (D1159): the tasks whose own line for a no was in view in the last frame.
	says       map[string]bool
	why        whyPlaces
	infoTask   string
	ctune      composerTuneState // D354: the model and effort chips under the task's composer
	infoCopied time.Time
	past       pastState     // D285: 做过的事 / Past tasks (past.go)
	pal        palState      // D391: 找任何东西 / Find anything, ⌘K (palette.go)
	cf         convFindState // D838: 在对话里找 / Find in the conversation (convfind.go)
	openAt     *openAt       // D838: a message being paged back to
	keysOpen   bool          // D456: 键盘 / Keyboard, ⌘/ (keymap.go)
	did        didState      // D300: 替你做过的 / Done for you (did.go)
	conv       convState     // D573: ⌘W's layer, ⌘[ ⌘]'s places (conventions.go)
}

// UndoWindow is how long a drop can be undone (D52).
const UndoWindow = 10 * time.Second

// ReadAfter is how long the conversation shows something new before it
// counts as read.
const ReadAfter = 1200 * time.Millisecond

// New makes the app's state.
func New(s *store.Store, t *theme.Tokens, l *i18n.Strings) *App {
	app := &App{
		S: s, T: t, L: l,
		Now:           time.Now,
		Local:         hints.Open(""),
		Status:        client.Connecting,
		taskDrafts:    map[string]string{},
		replyOpen:     map[string]bool{},
		bkOpen:        map[string]bool{},
		bkAll:         map[string]bool{},
		laterOpen:     map[string]bool{},
		laterPick:     map[string]*laterPick{},
		replyDraft:    map[string]string{},
		diffs:         map[string]*diffPane{},
		folderAsked:   map[string]int{},
		folderConfirm: map[string]*protocol.UndoConfirm{},
		taskLists:     map[string]*ui.ListState{},
		open:          map[string]bool{},
		historyAsked:  map[string]bool{},
		livingAway:    map[int64]bool{},
	}
	return app
}

func (a *App) send(frame any) {
	if a.Send == nil {
		return
	}
	// What the user said or chose is never dropped: until the server has
	// said welcome (just launched, or reconnecting), it waits in the
	// outbox and goes out right after the welcome.
	keep, msg := false, false
	if s, ok := frame.(protocol.Send); ok {
		a.saidHere.sent(s.ClientID)
	}
	switch frame.(type) {
	case protocol.Send, protocol.TaskSend:
		msg = true
	case protocol.Decide, protocol.TaskAction, protocol.PileHandReq, protocol.SidebarFrame, protocol.TaskGroupFrame:
		// D638: a Go belongs to the person's tap too: a dropped link sends it after welcome
		// (core answers one clientId once).
		keep = true
	}
	if !a.S.Welcomed || a.Status != client.Connected {
		if keep {
			a.outbox = append(a.outbox, frame)
		}
		if keep || msg {
			return // a message goes out from pending after the welcome
		}
	}
	if err := a.Send(frame); err != nil {
		a.StatusErr = err.Error()
		if keep {
			a.outbox = append(a.outbox, frame)
		}
		return
	}
	if _, ok := frame.(protocol.Hello); ok {
		a.saidHello() // #382: one welcome owed
	}
	if f, ok := frame.(protocol.TaskAction); ok && (f.Action == "merge" || f.Action == "open_pr" || f.Action == "merge_pr" && f.How != "stop") {
		if a.actSent == nil {
			a.actSent = map[string]string{}
		}
		a.actSent[f.TaskID] = f.Action
	}
}

// resendUnechoed sends again, in order, every message the server hasn't
// echoed yet: sent on a socket that went away, or never sent. A copy the
// server already has is not appended twice (it dedupes by clientId), and
// the conversation shows each message once (pending is keyed by clientId).
func (a *App) resendUnechoed() {
	echoed := map[string]bool{}
	for _, e := range a.S.Channel {
		if e.User != nil && e.User.ClientID != "" {
			echoed[e.User.ClientID] = true
		}
	}
	for _, p := range a.pending {
		// A message whose pictures are still going up goes when they land.
		if !echoed[p.clientID] && (len(p.atts) == 0 || allReady(p.atts)) {
			a.send(protocol.Send{T: "send", Text: p.text, ClientID: p.clientID, Media: idsOf(p.atts), Reply: p.reply.want(), Refs: p.refs, Quotes: quoteWants(p.quotes), Spoken: p.spoken})
		}
	}
	for _, t := range a.S.Tasks {
		for _, sd := range t.Sends {
			if sd.Delivered == "" && sd.Failed == "" && sd.ClientID != "" {
				var ids []string
				for _, m := range sd.Media {
					ids = append(ids, m.ID)
				}
				a.send(protocol.TaskSend{T: "task_send", TaskID: t.ID, Text: sd.Text, ClientID: sd.ClientID, Media: ids, Refs: sd.Refs, Points: sd.Points, Quotes: sd.Quotes, Piece: sd.Piece})
			}
		}
	}
}

// settleInDoubt runs once the replay after a welcome is in: a merge or
// draft PR whose result was lost with the old socket is done if the Log
// says so (the store already cleared Acting); otherwise it is Unsure,
// never a failure.
func (a *App) settleInDoubt() {
	for id, action := range a.inDoubt {
		if t := a.S.Task(id); t != nil && t.Acting == action {
			t.Acting = ""
			if action != "merge_pr" || !t.MergeSaid() {
				t.Unsure = action
			}
		}
	}
	a.inDoubt = nil
	// D715 (tapnow): a tap whose socket went away will hear no outcome; it is released, and
	// Try again is a fresh tap.
	a.actBook = nil
}

// RetryAction sends an action again after its result was lost.
func (a *App) RetryAction(t *store.Task) {
	action := t.Unsure
	if action == "" {
		return
	}
	t.Unsure, t.Acting = "", action
	a.integrate(t.ID, action, "")
}

// flushOutbox sends what waited for the connection, in order.
func (a *App) flushOutbox() {
	out := a.outbox
	a.outbox = nil
	for _, f := range out {
		a.send(f)
	}
}

// View is the window's content.
func (a *App) View(c *ui.Context) {
	a.changesTurn(c)
	a.leaveWorkSeen(c.WindowHidden()) // D1234
	a.convFrame(c)                    // D573: the layers counted, the place noted, the zoom
	a.noteOpened()                    // D1280: the home counts that Tasks was opened
	a.talkFeed(c)                     // D442: while talking hands-free, what came is said, on any page
	a.nameLeft()                      // D1276: a name typed and left by a key is kept
	defer a.keepDraftsFrame(c)        // #378: what the composers hold, kept once this frame has typed it
	if a.followAppearance(c) {
		a.uiTheme = nil
	}
	if a.uiTheme == nil || a.mdLang != a.L.Lang {
		if a.uiTheme == nil {
			a.uiTheme = a.T.UITheme(c.Theme())
		}
		// Chinese reading text is 1.75 high (D78).
		a.mdLang = a.L.Lang
		// D1167: led by what the words hold, as every other bubble is, never by the app's language.
		for md, lead := range map[*markdown.Options]float32{&a.md: 1.5, &a.mdHan: 1.75} {
			md.Theme = a.markdownTheme(a.T.PartnerSize, lead)
			md.ShareSelection = true   // D254: the bubble holds the selection and its menu (Reply, Copy)
			md.CodeBlock = a.codeBlock // Ducter's own 拷贝 (D242)
		}
		// D268: an agent's words in a task at 14, led by what the text holds
		// (1.6 Latin, 1.75 with Chinese), never by the app's language.
		a.mdTask.CodeBlock, a.mdTaskHan.CodeBlock = a.codeBlockTask, a.codeBlockTask
		a.mdTask.Theme, a.mdTaskHan.Theme = a.taskMarkdownTheme(1.6), a.taskMarkdownTheme(1.75)
		// D356: a link to a file opens in Ducter's own viewer (the home's
		// copy when the path is the home's); a web link as before.
		a.md.OnLink = a.mdLink(func() string { return "" })
		a.mdHan.OnLink = a.md.OnLink
		a.mdTask.OnLink = a.mdLink(func() string {
			if a.Route == RouteTask {
				return a.TaskID
			}
			return ""
		})
		a.mdTaskHan.OnLink = a.mdTask.OnLink
		for i, lead := range []float32{1.6, 1.75} {
			th := a.taskMarkdownTheme(lead)
			th.FontSize, th.Text = a.T.SM, a.T.InkSoft
			for j := range th.Headings {
				th.Headings[j].Size, th.Headings[j].Weight, th.Headings[j].Color = 1, 700, a.T.Ink
			}
			a.mdSaid[i] = markdown.Options{Theme: th, ShareSelection: true, OnLink: a.md.OnLink}
		}
	}
	c.SetTheme(a.uiTheme)
	a.winW, a.winH = c.Size()
	a.actSweep(c) // D715 (tapnow): no tap stays busy past actWait without a word
	a.drainActionResults(c)
	a.askFrame(c) // D1276
	if a.asksAt.pass(a.Now()) {
		c.After(time.Millisecond) // D1291: what moved is followed to where it comes to rest
	}
	a.askLost()
	a.askSaysRefused(c)
	a.watchStopAfter() // D161: 做完再停 lands wherever the window is
	a.MoveTick()       // D1211: what the move's door said
	a.BackupTick()     // D1212: and the backup's
	a.shortcuts(c)
	a.deskSettle(c) // D1154: a group two tasks just made is pinned and laid out
	a.settleNav()   // D535: a Keep's page lives only while On hand is shown
	a.titleTick(c)
	a.sayInstalled(c)
	a.toastAt = toastPlace{} // the place says again where its toasts go
	moving := a.movePage()
	ui.Column(c).Fill().Background(a.T.Bg).TextColor(a.T.Ink).Font(a.T.Body).
		ObserveInput(func(ev ui.InputEvent) {
			a.asksAt.input(ev, a.Now())
			if ev.Kind == ui.InputPointerDown {
				a.asksAt.where = a.askWhere()
			}
		}).
		HandleInput(func(ev ui.InputEvent) bool { // the wheel isn't observed, only handed on
			if ev.Kind == ui.InputScroll {
				a.asksAt.input(ev, a.Now())
			}
			return false
		}).Children(a.page(c, func() {
		switch {
		case a.PuttingIn:
			a.puttingInView(c)
		case a.title.on:
			a.setupActive() // the first check runs under the title
			a.titleView(c)
		case moving != "" && !a.conn.open:
			a.moveView(c, moving) // D1211: a move has the whole window
		case a.Unauthorized || a.conn.open:
			a.connect(c)
		case a.setupActive():
			a.setupView(c)
		case !a.shown() && a.Failed:
			a.firstRun(c)
		case a.level() == RouteOnHand:
			a.onHand(c)
		case a.Route == RouteTask:
			a.task(c)
		case a.Route == RouteDevices:
			a.devicesView(c)
		case a.Route == RoutePartner, a.Route == RouteSettings:
			a.settingsView(c)
		case a.Route == RoutePast:
			a.pastView(c)
		case a.Route == RouteDid:
			a.didView(c)
		case a.Route == RouteApps:
			a.appsView(c)
		default:
			a.conversationWithPartners(c) // D513: the list of partners at its left, with more than one
		}
	}))
	if a.S.Welcomed && moving == "" {
		a.newTaskCard(c)
		a.addFolderSheet(c) // D455
		a.switcher(c)       // D216: ⌘O, 打开任务
		a.convFindSheet(c)  // D838: ⌘F, 在对话里找
		a.keysSheet(c)      // D456: 键盘 / Keyboard
		a.liveView(c)
		a.phoneInstallSheet(c) // D217
		a.lendSheet(c)         // D347
		a.plugSheet(c)         // D678 (D677 part 4): Plugins' 它会 / 它不会
		a.tryBarSlot(c)        // D678 (D677 part 4): 试试 / Try it's bar
		a.pileSheet(c)         // D359
		a.handSheet(c)         // D385
		a.reviewSheet(c)       // D385
		if a.Route != RoutePast {
			a.redoSheet(c) // D1276: from a task's menu or /, wherever it was opened
		}
		a.pinsSheet(c) // D381
		a.phoneView(c)
	}
	a.viewer(c)     // D206: a picture, over everything
	a.fileViewer(c) // D239: a file a task showed
	a.landTell(c.WindowHidden())
	a.landWarm(c, a.landWide(), a.winH-ChromeH) // D1294
	a.toastSlot(c)                              // D527: every toast, in the one slot over the place's own content
}

// shortcuts: Esc goes up one level, Cmd+1 the conversation, Cmd+2 On
// hand, Cmd+3 Devices, Cmd+4 Partner, Cmd+, Settings, Cmd+K (and Cmd+O)
// Find anything (D391). (In Ducter.app the menu bar holds the same keys.)
func (a *App) shortcuts(c *ui.Context) {
	if a.moveKeys(c) {
		return // D1211: nothing behind a move's page to go to
	}
	if a.nt.open {
		return // the New task card has the keys (Esc closes it)
	}
	if a.oh.sw {
		if c.Shortcut(ui.Cmd, ui.KeyO) || c.Shortcut(ui.Cmd, ui.KeyK) || c.Shortcut(0, ui.KeyEscape) {
			a.oh.sw = false
		}
		return // the palette has the keys (D216, D391)
	}
	a.railKeys(c)    // D244: ⌘⇧] and ⌘⇧[ walk the tasks, from anywhere
	a.taskKeys(c)    // D456: ⌃1–⌃9 the nth task on hand; ⌘/ every key
	a.partnerKeys(c) // D497, D787: ⌥⌘1–⌥⌘8 the partners
	if a.navKeys(c) {
		return // D573: ⌘[ ⌘], a swipe between pages, a mouse's side buttons
	}
	switch {
	// D1154: a layout's keys. ⌃Tab / ⌃⇧Tab move the keyboard between its columns; ⌘\ opens the list
	// of what to put beside this one.
	case a.Route == RouteTask && c.Shortcut(ui.Ctrl, ui.KeyTab):
		a.deskStep(1)
	case a.Route == RouteTask && c.Shortcut(ui.Ctrl|ui.Shift, ui.KeyTab):
		a.deskStep(-1)
	case a.Route == RouteTask && c.Shortcut(ui.Cmd, ui.KeyBackslash):
		a.PickBeside()
	case c.Shortcut(ui.Cmd, ui.KeyO):
		a.OpenSwitcher()
	case c.Shortcut(ui.Cmd, ui.KeyN):
		a.NewTaskShortcut()
	case c.Shortcut(ui.Cmd, ui.KeyY):
		a.OpenPast("") // D285
	case c.Shortcut(ui.Cmd|ui.Shift, ui.KeyY):
		a.OpenDid() // D300
	case c.Shortcut(ui.Cmd, ui.Key1):
		a.Route = RouteConversation
	case c.Shortcut(ui.Cmd, ui.Key2):
		a.goTasks()
	case c.Shortcut(ui.Cmd, ui.Key3):
		a.OpenDevices()
	case c.Shortcut(ui.Cmd, ui.Key4):
		a.OpenPartner()
	case c.Shortcut(ui.Cmd, ui.Key5):
		a.OpenApps() // D410: 你的小应用 / Your apps
	case c.Shortcut(ui.Cmd, ui.KeyComma):
		a.OpenSettings()
	case c.Shortcut(ui.Cmd|ui.Alt, ui.KeyB):
		a.ToggleBench() // D214: the workbench, as VS Code's, Zed's and Codex's right panel
	case c.Shortcut(ui.Cmd|ui.Shift, ui.KeyD):
		a.ToggleDensity(c) // D457: an opened task, comfortable or compact
	case c.Shortcut(ui.Cmd, ui.KeyK):
		a.OpenSwitcher() // D391: 找任何东西 / Find anything (it was the composer, D216)
	case a.Route == RouteConversation && c.Shortcut(ui.Cmd, ui.KeyDown):
		a.ToLatest() // D254: to the newest message
	case c.Shortcut(0, ui.KeyEscape):
		if a.sbEsc() {
			break // D1023: a sidebar field written in place closes, as it was
		}
		if a.taskEsc() {
			break // D1276
		}
		if a.moveEsc() {
			break // D1211: a step back inside Where it runs
		}
		if a.closePops() {
			break // D534: Esc closes a composer's @ or / list first, and nothing else
		}
		if a.S.Live != nil && a.live.pointing {
			a.setLivePointing(false) // #294: Esc lets Point go; the chips stay
			break
		}
		if a.Route == RouteConversation && a.qs.open != "" {
			a.qs.open = "" // D737: a quote's note closes; the chip stays
			break
		}
		if a.Route == RouteTask && a.lines.open != "" {
			a.closeLineNote(a.TaskID) // D1160: a quoted line's note closes; the chip stays
			break
		}
		if a.Route == RouteTask && a.closeOpenEdit(a.TaskID) {
			break // D1285: the box closes; what was typed says it isn't saved
		}
		if a.Route == RoutePast {
			a.pastEsc() // D285: clears, then goes back
			break
		}
		if a.Route == RouteDid {
			a.didEsc() // D300: clears, then goes back
			break
		}
		if a.Route == RouteApps {
			a.appsEsc() // D410: a rename or a delete asked closes, then the place
			break
		}
		if a.Route == RouteConversation && a.CancelReply() {
			break // D236: Esc puts a reply away first
		}
		if a.Route == RouteConversation && a.lens != nil {
			a.lens = nil // D722: the subject lens leaves; the conversation stays
			c.Invalidate()
			break
		}
		if a.Route == RouteConversation && a.recallEsc() {
			break // D304: the 想起了 card or 这周记下的 closes, one step at a time
		}
		if a.tabEsc() {
			break // D1092: a tab being carried goes back
		}
		if a.locatorEsc() {
			break // D325: the locator's card closes first
		}
		if _, ok := a.agentOpen[a.TaskID]; ok && a.Route == RouteTask {
			a.CloseAgent(a.TaskID) // D813: a subagent's conversation goes back to its task
			break
		}
		if a.listEsc() {
			break // the list over a narrow window closes before Esc means anything to the task
		}
		if a.Route == RouteOnHand && a.keepEsc() {
			break // D533: a Keep's open editor closes first
		}
		if a.landEsc() {
			break // D1288: from a place back to the whole map
		}
		if a.Route == RouteOnHand && a.tableEsc() {
			break // D662: the list's ask, then its selection, then its filter
		}
		if !a.escDevice() {
			a.Up()
		}
	}
}

// Up goes up one zoom level: an opened task to On hand, On hand to the
// conversation.
func (a *App) Up() {
	switch a.Route {
	case RouteTask:
		if a.landOver() { // D1297: back into its house
			a.Route, a.back = RouteOnHand, nil
			return
		}
		if a.land.task.page {
			a.landBackTo()
			return
		}
		// A task the user just opened (New task, `ducter open`): back to
		// where they were.
		if b := a.back; b != nil && b.task == a.TaskID {
			a.back = nil
			if b.route == RouteTask && b.from != "" {
				a.OpenTask(b.from)
				return
			}
			if b.route != RouteTask {
				a.Route = b.route
				return
			}
		}
		a.Route = RouteOnHand
	case RouteOnHand:
		if a.oh.keep.open != "" {
			a.keepUp() // D535, D1153: from the Auto page, back to it: a Keep's page goes up to On hand's overview first
			return
		}
		a.Route = RouteConversation
	case RouteDevices, RoutePartner, RouteSettings:
		a.Route = RouteConversation
	case RoutePast:
		a.pastBack()
	case RouteDid:
		a.didBack()
	case RouteApps:
		a.appsBack()
	}
}

// mdLink handles a click on a link in the partner's or a task's words
// (MyGo's Markdown view, Options.OnLink): a file's path opens in the viewer
// (OpenFileLink, D356; taskID is the task it was shown in); http, https and
// mailto open as a link always has; anything else does nothing, as before.
func (a *App) mdLink(taskID func() string) func(string) {
	return func(u string) {
		if p := protocol.FileLinkPath(u); p != "" {
			a.OpenFileLink(p, taskID())
			return
		}
		// D1136: a relative path in a task's words is a file in its folder.
		if id := taskID(); id != "" {
			if p := protocol.TaskFileLink(u); p != "" {
				a.OpenFileLink(p, id)
				return
			}
		}
		l := strings.ToLower(u)
		if strings.HasPrefix(l, "http://") || strings.HasPrefix(l, "https://") || strings.HasPrefix(l, "mailto:") {
			a.openLink(u)
		}
	}
}

func (a *App) markdownTheme(size, leading float32) *markdown.Theme {
	th := markdown.DefaultTheme(a.uiTheme)
	th.FontSize = size
	th.LineHeight = leading
	th.Font = a.T.Body
	th.Text = a.T.Ink
	th.Muted = a.T.InkMuted
	th.Link = a.T.NeedsYou.Ink
	th.Strong = a.T.Ink
	th.StrongWeight = 700
	th.Code = a.T.Ink
	th.CodeBackground = a.T.Sunken
	th.CodeFont = a.T.Mono
	th.CodeSize = 0.86
	th.CodeBlockBackground = a.T.SurfaceRaised
	th.CodeBlockBorder = a.T.Line
	th.QuoteBar = a.T.Line
	th.Rule = a.T.Line
	return th
}

// taskProse is the size of an agent's words in an opened task (D268).
const taskProse = 14

// taskMarkdownTheme is an agent's words in an opened task (D268): 14 on the
// reading measure, paragraphs 10 apart and list items 4, headings one and
// three steps up at 600, code a step down in mono on a faint fill.
func (a *App) taskMarkdownTheme(leading float32) *markdown.Theme {
	th := a.markdownTheme(taskProse, leading)
	th.BlockSpacing = 10.0 / taskProse
	th.ItemSpacing = 4.0 / taskProse
	th.CodeSize = (taskProse - 1.0) / taskProse
	th.CodeBlockRadius = 8
	sizes := [6]float32{taskProse + 3, taskProse + 1, taskProse, taskProse, taskProse, taskProse}
	for i := range th.Headings {
		th.Headings[i].Size = sizes[i] / taskProse
		th.Headings[i].Weight = 600
		th.Headings[i].Top = 16.0 / taskProse
		th.Headings[i].Bottom = 6.0 / taskProse
		th.Headings[i].Rule = false
	}
	return th
}

// mdFor is the task's Markdown options for a text: its leading by what it holds.
func (a *App) mdFor(text string) *markdown.Options {
	if hasHan(text) {
		return &a.mdTaskHan
	}
	return &a.mdTask
}

// ---------- actions ----------

// secretRE finds what looks like a credential: GitHub, Anthropic, OpenAI,
// AWS and Slack tokens, and private keys (G-safety).
var secretRE = regexp.MustCompile(`ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-ant-[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{6,}|-----BEGIN [A-Z ]*PRIVATE KEY-----`)

// LooksSecret reports whether text holds what looks like a credential.
func LooksSecret(text string) bool { return secretRE.MatchString(text) }

// heldSend is a message held back because it looks like a key.
type heldSend struct {
	taskID, text string // taskID "" = to the partner
}

// SendMessage sends what the composer holds to the partner, and reports
// whether it went: text that looks like a key is held, and the composer
// keeps it, until the user says Send anyway or Don't send.
func (a *App) SendMessage(text string) bool {
	text = strings.TrimSpace(text)
	// D737: quotes alone may go ("say more about these").
	if text == "" && len(a.med().trays["conv"]) == 0 && len(a.qs.list) == 0 {
		return false
	}
	if LooksSecret(text) {
		a.held = &heldSend{text: text}
		return false
	}
	a.held = nil
	a.sendMessage(text)
	return true
}

// SendSpoken sends a turn said aloud in a hands-free talk (D442), marked spoken so the partner
// answers to be heard (D876). A secret said aloud is held as a typed one is.
func (a *App) SendSpoken(text string) bool {
	text = strings.TrimSpace(text)
	if text == "" {
		return false
	}
	if LooksSecret(text) {
		a.held = &heldSend{text: text}
		return false
	}
	a.held = nil
	a.sendTurn(text, true)
	return true
}

func (a *App) sendMessage(text string) { a.sendTurn(text, false) }

func (a *App) sendTurn(text string, spoken bool) {
	// Hold-to-talk put (some of) these words in: the partner reads them as heard.
	dictated := !spoken && a.vox.filled != "" && strings.Contains(text, a.vox.filled)
	a.nextClient++
	id := fmt.Sprintf("c%d-%d", a.Now().UnixMilli(), a.nextClient)
	// D206: the pictures in the tray go with it; until they're all up it waits, shown.
	atts := a.takeTray("conv")
	ready := allReady(atts)
	// D236: what it replies to goes with it, and the composer lets go of it.
	reply := a.rp.replying
	a.rp.replying = nil
	if reply != nil {
		if a.rp.pressIn == nil {
			a.rp.pressIn = map[string]bool{}
		}
		a.rp.pressIn[id] = true
	}
	refs := a.takeRefs("", text) // D534
	quotes := a.takeQuotes()     // D737
	a.pending = append(a.pending, pendingMsg{clientID: id, text: text, atts: atts, sent: ready, reply: reply, refs: refs, quotes: quotes, spoken: spoken})
	a.thinkingSince = a.Now()
	a.markRead()
	if ready {
		a.send(protocol.Send{T: "send", Text: text, ClientID: id, Media: idsOf(atts), Reply: reply.want(), Refs: refs, Quotes: quoteWants(quotes), Spoken: spoken, Dictated: dictated})
	}
	a.list.ScrollToEnd()
}

// sendLeftDraft (D481) sends the words left in a card's reply box after it
// was answered elsewhere, as a message quoting the card.
func (a *App) sendLeftDraft(d *store.DecisionState, text string) {
	a.nextClient++
	id := fmt.Sprintf("c%d-%d", a.Now().UnixMilli(), a.nextClient)
	var reply *replyTo
	if d.Seq > 0 {
		q := d.Said
		if q == "" {
			q = d.Question
		}
		reply = &replyTo{seq: d.Seq, from: "partner", quote: q}
	}
	a.pending = append(a.pending, pendingMsg{clientID: id, text: text, sent: true, reply: reply})
	a.thinkingSince = a.Now()
	a.markRead()
	a.send(protocol.Send{T: "send", Text: text, ClientID: id, Reply: reply.want()})
}

// Decide answers a decision.
func (a *App) Decide(id, option, text string) {
	if d := a.S.Decisions[id]; d != nil && d.Key != nil && option == "go" {
		return
	}
	if a.answers(id) { // D1291: or the press was meant for another question
		a.DecideNow(id, option, text)
	}
}

// DecideNow is Decide for an answer that is no press of a button: one held for Undo, a voice, a notification.
func (a *App) DecideNow(id, option, text string) {
	if d := a.S.Decisions[id]; d != nil {
		if d.Key != nil && option == "go" {
			return // D233: a key card's Go carries the key (keyButtons); a plain Go is refused
		}
		d.Pending, d.PendingText, d.AnsweredAt = option, text, a.Now()
		a.decideSent = append(a.decideSent, id)
	}
	a.replyOpen[id] = false
	a.markRead()
	a.send(protocol.Decide{T: "decide", DecisionID: id, Option: option, Text: text})
}

// decideRefused puts back the oldest answer the home refused: the error frame
// says only "decide: ..." (the frame's kind, not the card), and answers come
// back in the order they went. A pending answer that was refused must not hide
// its card everywhere until something else resolves it.
func (a *App) decideRefused() {
	for len(a.decideSent) > 0 {
		id := a.decideSent[0]
		a.decideSent = a.decideSent[1:]
		if d := a.S.Decisions[id]; d != nil && d.Resolved == nil && d.Pending != "" {
			d.Pending, d.AnsweredAt = "", time.Time{}
			return
		}
	}
}

// DecideAlways (D601) is Go with 以后这类直接做 / Always do this: the home
// keeps a standing permission where the card acted and says Go once.
func (a *App) DecideAlways(id string) {
	d := a.S.Decisions[id]
	if d == nil || (d.Always == nil && d.HandFrom == nil) || !a.answers(id) {
		return
	}
	d.Pending, d.AnsweredAt = "go", a.Now()
	a.replyOpen[id] = false
	a.markRead()
	a.decideSent = append(a.decideSent, id)
	a.send(protocol.Decide{T: "decide", DecisionID: id, Option: "go", Always: true})
}

// OpenTask opens a task, always (D1154): in its group's layout when it stands in one, else alone.
// One already in the layout in front comes to the front there, with no travel.
func (a *App) OpenTask(id string) {
	if d := a.deskNow(); d != nil && d.has(id) {
		a.deskTab(id)
		return
	}
	a.showTask(id)
}

// showTask is the route to a task, and what it needs asked for.
func (a *App) showTask(id string) {
	a.landTakes() // D1297: over the map while that is what is looked at
	a.Route, a.TaskID = RouteTask, id
	a.pieces.look = listLook{} // a fresh look at it
	a.dsk.pick = deskPick{}
	a.Local.SetFocusFront(a.deskKey(id), id)
	a.markRead()
	// D284: what the store holds shows at once; the newest window is asked
	// only when it was never loaded or a reconnect may have left a gap.
	// D320: and its session index, which lays out the whole session.
	// D1068: the newest window first, the index after: a task opened for the first time has
	// its index made on the home, and the screen the person waits on never waits behind it.
	if t := a.S.Task(id); t == nil || !t.HistoryLoaded || t.HistStale {
		a.askHistory(id, 0)
	}
	a.askIndex(id)
	a.refreshDiff(id)
}

// SendToTask talks to a task directly; the transcript shows the text at
// once, then how it was delivered.
func (a *App) SendToTask(id, text string) bool { return a.SendToTaskMode(id, text, "") }

// SendToTaskMode is SendToTask with how it lands while the task works
// (D268): "steer" (read at its next step), "queue" (after this turn), or ""
// for the runner's own choice.
func (a *App) SendToTaskMode(id, text, mode string) bool {
	text = strings.TrimSpace(text)
	// D706: a send with only pins is allowed (the notes carry the ask).
	if text == "" && len(a.med().trays["task:"+id]) == 0 && len(a.taskPoints[id]) == 0 && len(a.lines.by[id]) == 0 {
		return false
	}
	if len(a.lineQuotesOf(id)) > 0 && a.homeTooOld("line_quotes") {
		return false // they stay in the composer
	}
	if LooksSecret(text) {
		a.held = &heldSend{taskID: id, text: text}
		return false
	}
	a.held = nil
	a.sendToTask(id, text, mode)
	return true
}

func (a *App) sendToTask(id, text, mode string) {
	a.nextClient++
	cid := fmt.Sprintf("t%d-%d", a.Now().UnixMilli(), a.nextClient)
	// D206: pictures still going up hold the message (shown) until they land.
	atts := a.takeTray("task:" + id)
	points := a.takeTaskPoints(id) // D706: the pins leave the composer with the words
	quotes := a.takeLineQuotes(id) // D1160: and the lines
	piece := a.takeAbout(id)
	if !allReady(atts) {
		m := a.med()
		m.taskWait = append(m.taskWait, &taskWait{taskID: id, text: text, clientID: cid, mode: mode, atts: atts, points: points, quotes: quotes, piece: piece, at: a.Now()})
		return
	}
	a.sendToTaskWith(id, text, cid, mode, atts, points, quotes, piece)
}

// sayToTask sends a button's own words to a task (D1285): what is begun in its
// composer stays there.
func (a *App) sayToTask(task *store.Task, text string) {
	a.nextClient++
	a.sendToTaskWith(task.ID, text, fmt.Sprintf("t%d-%d", a.Now().UnixMilli(), a.nextClient), a.steerMode(task), nil, nil, nil, "")
	if a.lines.told == nil {
		a.lines.told = map[string]int64{}
	}
	a.lines.told[task.ID] = newestSeq(task) // told this, its result isn't offered as it was
	a.benchOf(task.ID).page.newVisit()
}

// SendHeld sends the held message after all, and empties its composer.
func (a *App) SendHeld() {
	h := a.held
	if h == nil {
		return
	}
	a.held = nil
	if h.taskID == "" {
		a.sendMessage(h.text)
		a.draft = ""
		return
	}
	a.sendToTask(h.taskID, h.text, "")
	a.taskDrafts[h.taskID] = ""
}

// DropTask puts a task down. Issue #293: the undo moment and the "already put down" answer come
// from the home's action_result, so On hand's Put down and ⋯'s Cancel task behave the same and
// neither claims a drop that did not happen.
func (a *App) DropTask(id string) {
	a.actTask("task:"+id+":drop", id, "drop", nil) // D715 (tapnow): the shared path
}

// EndTask (D602) is 结束任务 / End task on a finished task an open PR still
// holds: each PR is let go (Ducter stops following it; it stays open on
// GitHub), so the task is done as it is.
func (a *App) EndTask(id string) {
	a.ending = ""
	a.actTask("task:"+id+":end", id, "end", nil) // D715 (tapnow): the shared path
}

// UndoDrop picks the task just dropped up again.
func (a *App) UndoDrop() {
	if a.dropped == "" || a.Now().After(a.undoUntil) {
		return
	}
	a.actTask("task:"+a.dropped+":reopen", a.dropped, "reopen", nil) // D715 (tapnow)
	a.dropped = ""
}

// TaskAction sends interrupt or reopen.
func (a *App) TaskAction(id, action string) {
	a.actTask("task:"+id+":"+action, id, action, nil) // D715 (tapnow): the shared path
}

// CantAction (D395) fixes a task that couldn't start: start_at starts it on
// that computer's copy, clone_here clones it where it was, reopen asks the
// computers again.
func (a *App) CantAction(id, action, device string) {
	if f, ok := a.actTaskFrame("task:"+id+":"+action, id, action, func(f *protocol.TaskAction) { f.Device = device }); ok {
		a.cantSend(*f)
	}
}

// GoOnAllDefaults takes the default of every open decision a row would answer (answersInRow):
// one that has to be read first is never answered by a press on all of them.
func (a *App) GoOnAllDefaults() {
	for _, d := range a.defaultable() {
		opt := d.DefaultOption
		if opt == "" {
			opt = "hold"
		}
		a.DecideNow(d.DecisionID, opt, "")
	}
}

// goAllButton is 都按默认 / Go on all defaults: only worth it with two or more. It is another button once one of them
// came or went, so a press meant for two never answers three (D1291).
func (a *App) goAllButton(c *ui.Context, button func(label string) bool) {
	open := a.defaultable()
	if len(open) < 2 {
		return
	}
	id := "all:"
	for _, d := range open {
		id += "+" + d.DecisionID
	}
	box := ui.Row(c.Key("goall")).AlignItems(ui.Center).Shrink(0)
	a.askSpotAt(box, id, a.T.RadiusSM)
	box.Children(func() {
		if button(a.L.T("decision.goall", len(open))) && a.answers(id) {
			a.GoOnAllDefaults()
		}
	})
}

// defaultable are the open decisions that have a default to go with:
// an irreversible one never goes ahead without the user.
func (a *App) defaultable() []*store.DecisionState {
	var out []*store.DecisionState
	for _, d := range a.S.OpenDecisions() {
		if a.answersInRow(d) {
			out = append(out, d)
		}
	}
	return out
}

// markRead tells the server the user has seen the conversation so far.
func (a *App) markRead() {
	if up := a.S.ChannelSeq; up > a.S.ReadUpTo && up > a.readSent {
		a.readSent = up
		a.send(protocol.Read{T: "read", UpToSeq: up})
	}
}

// readWhenSeen marks the conversation read once it has shown something
// new for ReadAfter while the window is in front.
func (a *App) readWhenSeen(c *ui.Context) {
	// D254: what came is read once it is seen: not while the reader is up the conversation.
	first, last := a.list.Visible()
	up := a.S.ChannelSeq
	if up <= a.S.ReadUpTo || up <= a.readSent || !c.WindowActive() || c.WindowHidden() || (last >= first && !a.list.AtEnd()) {
		a.unreadAt = time.Time{}
		return
	}
	now := a.Now()
	if a.unreadAt.IsZero() {
		a.unreadAt = now
	}
	if wait := a.unreadAt.Add(ReadAfter).Sub(now); wait > 0 {
		c.After(wait)
		return
	}
	a.unreadAt = time.Time{}
	a.markRead()
}

// Welcomed is called when the server says welcome: a stale store starts
// over, and the open task asks for its stream again (live task events go
// only to sockets that asked).
func (a *App) Welcomed() {
	a.Failed = false
	a.readSent = 0
	// D652: the socket that was waiting for Mem is gone; the row stops waiting (a fresh page asks again).
	a.memPage.busy, a.memPage.busyOp, a.memPage.busyTitle = "", "", ""
	a.Status = client.Connected // a welcome means the socket is up
	// D1082: a list asked while the socket was down was never sent (a.send drops it), and its
	// asked mark kept it from asking again: Past tasks stayed blank until the words changed. A
	// welcome makes the open lists ask again.
	a.past.asked, a.past.made.asked, a.did.asked = false, false, false
	// D204: a clone in flight asks again on the new socket (the same clone, by its id).
	a.resendClone()
	a.resendGitLogin()
	// What the old socket left unanswered: messages go again (deduped by
	// the server), actions are settled from the Log after the replay.
	if len(a.actSent) > 0 {
		if a.inDoubt == nil {
			a.inDoubt = map[string]string{}
		}
		for id, act := range a.actSent {
			a.inDoubt[id] = act
		}
	}
	a.actSent = nil
	a.resendUnechoed()
	a.flushOutbox()
	if a.Route == RouteTask && a.TaskID != "" {
		a.askHistory(a.TaskID, 0)
		a.askIndex(a.TaskID)
	}
	a.warmMedia() // D1093: the files' connection up again with the socket
	// D1068: a linked file the old socket never answered is asked again on the new one.
	if fv := a.fileView; fv != nil && fv.link != "" && fv.loading {
		a.askFileLink(fv)
	}
	// Devices are pushed only to sockets that asked: ask again on a new one.
	inSettings := a.Route == RoutePartner || a.Route == RouteSettings
	if a.Route == RouteDevices || inSettings || !a.S.DevicesAt.IsZero() {
		a.send(protocol.DevicesReq{T: "devices"})
	}
	// Settings, too: the Partner page, and whether (and when) this Mac
	// shows notifications.
	if a.S.Settings != nil || inSettings || a.Desktop != nil {
		a.send(protocol.SettingsReq{T: "settings"})
	}
	// D673 (private research, 2026-11-28) phase 1): the active theme applies on every open, not just in Settings.
	a.send(protocol.ThemesReq{T: "themes"})
	// Connections (D96): same, once the Partner page asked.
	if a.S.ConnAsked || inSettings {
		a.send(protocol.ConnectionsReq{T: "connections"})
	}
	// D226: the day (and its reading problem) is asked again on a new
	// socket once asked: a restarted home may read again, or no longer.
	if a.S.Day != nil || (inSettings && a.settingsTab() == TabNotify) {
		a.send(protocol.ProactiveDayReq{T: "proactive_day"})
	}
}

// forgetShown drops everything shown from a Log: it started over, or the
// app now talks to another Ducter.
func (a *App) forgetShown() {
	if a.LastScreen != nil {
		a.LastScreen.Forget()
	}
	a.fromKept = false
	a.forgetKept()
	a.dropGoneDrafts(-1) // #378: quotes and replies named that Log's messages; the words stay
	a.S.Reset()
	a.pending, a.diffs = nil, map[string]*diffPane{}
	a.actSent, a.inDoubt = nil, nil
	a.taskLists = map[string]*ui.ListState{}
	a.historyAsked = map[string]bool{}
	a.livingAway = map[int64]bool{}
	a.headRows = nil
	if a.Route == RouteTask {
		a.Route = RouteConversation
	}
}

// Receive applies a server frame on the UI thread. A welcome from a Log
// that started over (its head behind our cursor) resets the store and
// says hello again from the start.
func (a *App) Receive(f protocol.ServerFrame) {
	earlier := f.T == "welcome" && a.heardWelcome()
	switched := f.T == "welcome" && a.sw.to != "" && a.sw.sameSock && !earlier
	if a.switchFrame(&f, earlier) {
		return // D541: the conversation the switch left
	}
	if f.T == "partner_peek" {
		a.tookPeek(f)
		return
	}
	if f.T == "conv_find_result" {
		a.tookConvFind(f)
		return
	}
	if a.S.Stale(f) {
		a.forgetShown()
		a.send(protocol.Hello{T: "hello", Locale: string(a.L.Lang), TZ: localZone(), Client: "desktop"})
	}
	a.noteResults(f)
	if f.T == "action_result" {
		a.actResolve(f) // D715 (tapnow): the tap whose id it echoes is released
	}
	if f.T == "keep_result" {
		a.keepAnswered(f.ID)
	}
	if f.T == "welcome" {
		a.homeCan, a.homeSaid = f.Can, true
		a.pieces.asked = ""       // a new socket: the open task's list is asked again
		a.oh.keep.pending = false // a new socket: the open page is asked again at once
		a.keepAhead = nil
	}
	if f.T == "sidebar_result" || f.T == "task_group_result" {
		a.aheadAnswered(f.ClientID, f.OK, f.WbError) // D1036: settles the change it names
		a.aheadShow()
		return
	}
	if f.T == "task_terminal" {
		a.terminalAnswered(f)
		return
	}
	a.S.Apply(f)
	if f.T == "task_list" {
		a.listCame(f.TaskID)
	}
	if f.T == "task_agreed_done" && !f.OK {
		a.toast(a.L.T("agreed.gone"))
	}
	if f.T == "task_list_done" {
		a.listAnswered(f)
		if !f.OK && (f.Op == "rest" || f.Op == "again") {
			a.toast(a.L.T("pieces.untold"))
		}
	}
	if f.T == "on_hand" || f.T == "welcome" {
		a.aheadSettled() // what the home said yes to, it now holds itself
		a.aheadShow()
	}
	if f.T == "events" {
		a.applyOwnLines(f.Events) // D866: a device's own setting said from this Mac
	}
	if f.T == "welcome" {
		a.dropGoneDrafts(f.HeadSeq) // #378: a kept quote or reply past the Log's head names nothing
		a.standInAsked = false      // D967: asked again by the next view that reads it
	}
	if f.T == "agents" {
		noteAcpAgents(f.Agents) // D760: installed ACP agents wear ACP's coin
	}
	if f.T == "devices" {
		// D772: every computer's own ACP agents, as its card's tiles say them.
		for _, dv := range a.S.Devices {
			for _, h := range dv.Harnesses {
				if h.Acp {
					noteAcpAgent(h.Harness, h.Name)
				}
			}
		}
	}
	if a.bridge != nil {
		a.bridge.receive(f) // D405: an app window's data, answers, refusals
	}
	if f.AppsF != nil && f.AppsF.T == "apps" {
		a.dockFollow() // D562: an app kept in the Dock follows its renames; a deleted one leaves
	}
	a.liveIndex(f)
	if f.T == "task_history" || f.T == "task_index" {
		a.pageHistory(f.TaskID)
	}
	a.followUserLanguage()
	a.Local.SetPersonaName(a.S.PersonaName) // D262: the next launch starts with it
	switch f.T {
	case "going_away":
		a.restartAt = a.Now()
	case "welcome":
		a.restartAt = time.Time{}
		if switched {
			a.switchWelcomed()
		} else {
			a.sw.peeked = nil // a new socket asks again
			a.ctune.askedFor = ""
			a.Welcomed()
		}
		a.peekOthers()
	case "partners":
		a.partnersCame(f) // D975: an order sent stays drawn until answered
		a.peekOthers()
		a.syncFigures()  // #374: a partner's own figure's frames
		a.drawnArrived() // D808: a partner added from its card here walks in
	case "settings":
		// D296: a trust change's word waits for the home's own settings frame.
		a.flushSaidAfter()
	case "rules":
		// D296: a rule's removal is said once the home's rules no longer have it.
		a.flushRuleRemove()
	case "source_result":
		// D296: a source's choice or removal is said at once, even if the pane is drawn next frame.
		a.todosInit()
	case "action_result":
		delete(a.actSent, f.TaskID)
		if f.Action == "stop_background" && !f.OK {
			a.bgRefusedFor(f.TaskID)
		}
	case "outside_adopted":
		a.outsideAdopted(f.Past) // D299 (pastoutside.go)
	case "outside_hidden":
		a.askPast()
	case "media_keys":
		a.keysCame(f.MediaKeys)
	case "devices":
		// The open switch's group heads read this frame; refresh its candidates too,
		// whose waits were computed from the device states in the previous one.
		if a.lo.switchFor != "" {
			a.send(protocol.CandidatesReq{T: "candidates", TaskID: a.lo.switchFor})
		}
		a.hintThisMac()
		a.restartForPlan() // D224: this app's own step comes last
	case "update_all_result":
		if f.OK && f.ID != "" && a.updAllAsked {
			a.updAllMine, a.updAllAsked = f.ID, false
		}
	case "on_hand":
		a.fromKept = a.fromKept && !a.S.Welcomed // the replay is in: from here it is the home's own
		a.aheadSoon()                            // D1068
		// on_hand closes the replay that follows a welcome.
		if a.inDoubt != nil {
			a.settleInDoubt()
		}
		// D481: questions this window and the home disagree about: the home's own events for them.
		if a.S.Welcomed {
			if ids := a.S.TakeAsksWanted(); len(ids) > 0 {
				a.send(protocol.AsksGet{T: "asks_get", IDs: ids})
			}
		}
	case "task_bulk_result", "task_bulk_undone":
		a.bulkCame(f) // D662: said with its Undo on the next frame (onhandtable.go)
	case "live_point":
		// #294 Phase 3: what a click in Point found on the live view's frame.
		a.livePointCame(f.LivePoint)
	case "mem_done":
		// D652: 改 / 忘掉 on Memory answered after Nowledge Mem did (or didn't).
		a.memDone(f.MemDone)
	case "error":
		// A decide the home refused answers nothing: put its card back.
		if strings.HasPrefix(f.Message, "decide:") {
			a.decideRefused()
		}
		// D961: Mem didn't take an Undo on two memories the partner settled.
		if strings.HasPrefix(f.Message, "mem_undo:") {
			a.toast(a.L.T("did.mem.refused"))
		}
	}
	a.Applied(f)
}

// followUserLanguage speaks the language of the user's first message,
// unless DUCTER_LOCALE pins one (LocaleFixed). Any language (D292): a
// Korean first message keeps "ko" (and the next launch starts in it); the
// words come from the first table on its chain (ko → English). The window's
// language is the prior (lang.Resolve): a message that shows only its
// script ("准备 App Store Connect", Latin with no telling word) keeps it.
func (a *App) followUserLanguage() {
	if a.LocaleFixed || a.localeSet {
		return
	}
	for _, e := range a.S.Channel {
		if e.User == nil {
			continue
		}
		if i18n.FromText(e.User.Text) != "" {
			l := i18n.Lang(lang.Resolve(e.User.Text, string(a.L.Locale)))
			a.localeSet = true
			a.Local.SetSpokeLang(string(l)) // D262: the next launch starts in it
			if next := i18n.New(l); next.Locale != a.L.Locale {
				words := next.Lang != a.L.Lang
				a.L = next
				if words && a.OnLanguage != nil {
					a.OnLanguage(a.L) // the menus follow
				}
			}
		}
		return
	}
}

// Applied is called after the store applied a frame: it refreshes what
// follows the stream, as the open task's diff.
func (a *App) Applied(f protocol.ServerFrame) {
	// D142: a folder's list came back; ask once more if something changed meanwhile.
	if f.T == "wb" {
		a.wbFrame(f)
		return
	}
	if f.T == "file_open" {
		a.fileOpenFrame(f) // D356: a linked file, or why not
		return
	}
	if f.T == "mem_file_save" {
		a.memFileFrame(f) // D566: a file kept in Nowledge Mem, or why not
		return
	}
	if f.T == "folder_changes" {
		again := a.folderAsked[f.TaskID] == 2
		delete(a.folderAsked, f.TaskID)
		if again {
			a.askFolder(f.TaskID)
		}
		return
	}
	if a.Route != RouteTask || a.TaskID == "" {
		return
	}
	for _, ev := range f.Events {
		if ev.Stream == protocol.TaskStream(a.TaskID) && (ev.Kind == protocol.KindTaskEvent || ev.Kind == protocol.KindCheckpoint || ev.Kind == protocol.KindReport) {
			a.refreshDiff(a.TaskID)
			return
		}
	}
	if f.T == "task_history" && f.TaskID == a.TaskID {
		a.refreshDiff(a.TaskID)
	}
}

// ---------- formatting ----------

func (a *App) stateLabel(att protocol.Attention) string {
	if att == protocol.DoneClaimed {
		// A finished task reads "Done". done? means Ducter couldn't check
		// its evidence and the partner hasn't confirmed it yet, usually for
		// seconds (focus-window-states.md, done? → done).
		att = protocol.Done
	}
	return a.L.T("state." + string(att))
}

func (a *App) duration(d time.Duration) string {
	switch {
	case d < time.Minute:
		return a.L.T("time.now")
	case d < time.Hour:
		return a.L.T("time.min", int(d.Minutes()))
	}
	return a.L.T("time.hour", int(d.Hours()))
}

// rhythm is how often, as people say it (D533): 每 45 分钟, 每小时, 每 2 小时,
// 每天 (never 每 1 小时); every hour, every 2 hours. duration says a span.
func (a *App) rhythm(d time.Duration) string {
	m := int(d.Round(time.Minute).Minutes())
	if m < 1 {
		m = 1
	}
	switch {
	case m%1440 == 0 && m == 1440:
		return a.L.T("every.day")
	case m%1440 == 0:
		return a.L.T("every.days", m/1440)
	case m == 60:
		return a.L.T("every.hour")
	case m%60 == 0:
		return a.L.T("every.hours", m/60)
	}
	return a.L.T("every.min", m)
}

func (a *App) ago(ts string) string {
	t := store.ParseTime(ts)
	if t.IsZero() {
		return ""
	}
	d := a.Now().Sub(t)
	switch {
	case d < time.Minute:
		return a.L.T("time.now")
	case d < time.Hour:
		return a.L.T("time.ago.min", int(d.Minutes()))
	}
	return a.L.T("time.ago.hour", int(d.Hours()))
}

func clock(ts string) string {
	t := store.ParseTime(ts)
	if t.IsZero() {
		return ""
	}
	return i18n.Clock(t)
}

// agentName is who does a task in words: an ACP agent plugin's own name (issue #343), never its id.
func (a *App) agentName(task *store.Task) string {
	if task != nil && task.Card != nil && task.Card.HarnessName != "" {
		return task.Card.HarnessName
	}
	if task == nil {
		return ""
	}
	return harnessName(task.Harness())
}

func harnessName(h string) string {
	switch h {
	case "claude-code":
		return "Claude Code"
	case "codex":
		return "Codex"
	case "pi":
		return "pi"
	case "deepseek-harness":
		return "DeepSeek Harness"
	case "antigravity":
		return "Antigravity"
	case "cursor":
		return "Cursor"
	case "devin":
		return "Devin CLI"
	case "kimi":
		return "Kimi Code CLI"
	case "opencode":
		return "OpenCode"
	case "dim":
		return "Dim"
	case "bub":
		return "Bub"
	case "grok":
		return "Grok Build"
	}
	if n := acpAgentNames[h]; n != "" {
		return n
	}
	return h
}

func harnessBadge(h string) string {
	switch h {
	case "claude-code":
		return "cc"
	case "codex":
		return "cx"
	case "deepseek-harness":
		return "ds"
	case "antigravity":
		return "ag"
	case "cursor":
		return "cu"
	case "devin":
		return "dv"
	case "kimi":
		return "km"
	case "opencode":
		return "oc"
	case "dim":
		return "dm"
	case "bub":
		return "bb"
	case "grok":
		return "gk"
	}
	if len(h) >= 2 {
		return h[:2]
	}
	return h
}

// bodyParts is who does a task as separate facts: the agent, its model,
// its effort (D202), each its own element on screen (D291, `facts`).
func (a *App) bodyParts(t *store.Task) []string {
	parts := []string{}
	if h := harnessName(t.Harness()); h != "" {
		parts = append(parts, h)
	}
	if m := t.Model(); m != "" {
		parts = append(parts, a.modelWord(t.Harness(), t.Place().Device, m))
	}
	if e := t.Effort(); e != "" {
		parts = append(parts, a.effortWord(e)) // D202
	}
	return parts
}

// bodyLine is bodyParts read as a list, for an accessible name or a
// sentence's slot; on screen draw bodyParts with `facts` (D291).
func (a *App) bodyLine(t *store.Task) string {
	return spoken(a.L, a.bodyParts(t)...)
}

// device names a device; the main process's own is "this Mac".
func (a *App) device(d string) string {
	if d == "" || d == "local" {
		return a.L.T("device.local")
	}
	return d
}

func lastPath(p string) string {
	p = strings.TrimRight(p, "/")
	if i := strings.LastIndex(p, "/"); i >= 0 {
		return p[i+1:]
	}
	return p
}

// defaultIn is how long until a decision's default applies, or false.
func (a *App) defaultIn(d *store.DecisionState) (time.Duration, bool) {
	at := store.ParseTime(d.DefaultAt)
	if at.IsZero() || !d.Reversible {
		return 0, false
	}
	return at.Sub(a.Now()), true
}

// mdTalk is how a message of the partner's is set: led by what it holds.
func (a *App) mdTalk(text string) *markdown.Options {
	if hasHan(text) {
		return &a.mdHan
	}
	return &a.md
}
