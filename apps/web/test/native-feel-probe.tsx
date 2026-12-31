// D743 (native feel): the probe page native-feel.test.ts bundles and opens in headless Chrome.
// Every shared control it names is drawn here as the app draws it (controls.tsx itself), beside the
// content a person reads and copies: a partner's message, a code block, a document, a file, the
// words in Select text, an opened task's transcript, and the fields.
import { render } from "preact";
import {
  AddRow, AppTile, AskText, BackRow, BackstoryLine, BackstoryStep, Btn, CalLeaf, Chev, Chip, ChipButton, Choice, ChoiceMark, CodeChip, CodeToCopy,
  CoinButton, CountDoor, CountPebble, CrumbStep, DangerButton, EditRow, FactPill, Facts, Field, GoesOutBox, FileChip, FindField, Fold, ChangeBox, How, IconBtn, KeyCaps,
  DragGrip, KeyHint, KindMark, LinkBtn, ListRow, MenuRow, MoreButton, NavBtn, NeedsDoor, Notice, NumberField, OpenRow, OptionRow, RowAct, Pill, PlaceSeg, PlacesMenu,
  PluginCard, RailTab, RenameTitle, SectionHead, Seg, SelectionBar, SelectRow, GoRow, SetupStep, SocketButton, StepNumber, StepRow, Switch, TableRow, Tag, TaskLink, TextBox,
  TextLink, TimeCol, Toggle, TrayRow, TryBar, WorkHead, LookTiles, FindOpener, SidebarHead, SidebarPlace, SidebarRow, MarkRow, PageLine, ListLineRow,
} from "../src/controls.tsx";

const no = () => {};
const C = (name: string, el: preact.ComponentChildren) => (
  <div class="probe" data-c={name}>
    {el}
  </div>
);

const controls = (
  <div id="controls">
    {C("MarkRow", <MarkRow mark={null} title="搜索 Search" line="另一个 AI 正在检查" open={false} onClick={no} />)}
    {C("PageLine", <PageLine id="pl" text="打开比旧版快" note="两台设备同时改了" about="改这一条" onClick={no} />)}
    {C("ListLineRow", <ListLineRow mark={null} lead="做好 10 样，还剩 18 样" done={10} now={3} total={28} />)}
    {C("Btn", <Btn kind="primary" label="去做 Go" onClick={no} />)}
    {C("NavBtn", <NavBtn label="任务 Tasks" onClick={no} />)}
    {C("PlaceSeg", <PlaceSeg segs={[{ key: "a", label: "对话", about: "对话", glyph: null, on: true, go: no }, { key: "b", label: "任务", about: "任务", glyph: null, on: false, go: no }]} />)}
    {C("PlacesMenu", <PlacesMenu segs={[{ key: "a", label: "对话", glyph: null, on: true, go: no }]} />)}
    {C("LinkBtn", <LinkBtn kind="secondary" href="https://example.invalid/pr/1" label="看 PR See the PR" />)}
    {C("TextLink", <TextLink label="怎么做 How" onClick={no} />)}
    {C("Chev", <Chev />)}
    {C("NeedsDoor", <NeedsDoor words="3 个待你处理" about="3 needs you" onClick={no} />)}
    {C("CountDoor", <CountDoor words="还有 12 个" about="12 more" onClick={no} />)}
    {C("CountPebble", <CountPebble n={4} />)}
    {C("AddRow", <AddRow label="加一个文件夹 Add a folder" onClick={no} />)}
    {C("Toggle", <Toggle label="读出回答 Read answers aloud" help="只在这台手机" checked={true} onChange={no} />)}
    {C("How", <How about="Mem" detail="一份记忆，所有电脑共用。" />)}
    {C("DangerButton", <DangerButton label="忘掉这台 Forget this one" onClick={no} />)}
    {C("MoreButton", <MoreButton label="更多 More" open={false} onClick={no} />)}
    {C("DragGrip", <DragGrip id="p2" label="拖动调整小家的顺序 Drag to reorder Home" onStart={no} onKey={no} />)}
    {C("CoinButton", <CoinButton harness="claude" name="Claude Code" label="Claude Code" off={false} dot={false} running={false} pop={false} sel={false} onClick={no} />)}
    {C("SocketButton", <SocketButton label="Codex" sel={false} onClick={no} />)}
    {C("Chip", <Chip label="日历 Calendar" look="on" onClick={no} />)}
    {C("Fold", <Fold title="细节 Details" summary="3 步">正文</Fold>)}
    {C("StepNumber", <StepNumber n={2} />)}
    {C("StepRow", <StepRow mark="1" title="装好 Install" sub="一分钟" open={false} onClick={no} />)}
    {C("SetupStep", <SetupStep n={1} look="now" title="连上 GitHub" state="正在做" />)}
    {C("ListRow", <ListRow art="data:image/gif;base64,R0lGODlhAQABAAAAACw=" name="Codex" word="已连接" onClick={no} />)}
    {C("BackRow", <BackRow label="设置 Settings" onClick={no} />)}
    {C("RailTab", <RailTab art={<span />} label="伙伴 Partner" badge="有更新" on={true} onClick={no} />)}
    {C("Seg", <Seg label="主题" value="light" options={[{ v: "light", label: "浅色 Light" }, { v: "dark", label: "深色 Dark" }]} onPick={no} />)}
    {C("AppTile", <AppTile label="记账 Spend" sub="今天 3 笔" onClick={no} />)}
    {C("Pill", <Pill label="在哪 Where" about="where" open={false} onClick={no}>hel</Pill>)}
    {C("Choice", <Choice label="这台 Mac" on={true} onClick={no}>这台 Mac</Choice>)}
    {C("ChoiceMark", <ChoiceMark on={true} />)}
    {C("SelectRow", <SelectRow label="中文" on={true} onClick={no}>中文</SelectRow>)}
    {C("GoRow", <GoRow onClick={no}>第 2 步</GoRow>)}
    {C("MenuRow", <MenuRow label="拷贝 Copy" on={false} onClick={no}>拷贝 Copy</MenuRow>)}
    {C("Facts", <Facts items={["nowledge-co/mem", "2 分钟前"]} />)}
    {C("KindMark", <KindMark kind="ask" />)}
    {C("CalLeaf", <CalLeaf month="11月" day="30" weekday="周一" />)}
    {C("OpenRow", <OpenRow tile={<span>T</span>} title="Telegram" line="已连上" open={false} onClick={no} />)}
    {C("RowAct", <RowAct label="换到小满" onClick={no}><span>小满</span><span class="grow">管家里的事</span></RowAct>)}
    {C("Switch", <Switch label="通知 Notifications" on={true} onChange={no} />)}
    {C("CrumbStep", <CrumbStep label="项目 Projects" onClick={no} />)}
    {C("OptionRow", <OptionRow at={true} onClick={no}>修好登录 Fix the sign-in</OptionRow>)}
    {C("SectionHead", <SectionHead label="正在做 Working" />)}
    {C("Tag", <Tag text="Auto" />)}
    {C("ChipButton", <ChipButton label="hel" onClick={no} />)}
    {C("GoesOutBox", <GoesOutBox goes={{ facts: [{ label: "收件人 To", value: "a@example.com" }], text: "你好 Hello" }} />)}
    {C("ChangeBox", <ChangeBox shown={[{ label: "加上 Added", text: "给客人退款 Refund a customer" }]} folded={[]} more="" less="" whole="" about="书店订单" open={false} onToggle={() => {}} />)}
    {C("BackstoryLine", <BackstoryLine quote="修好 CI" open={false} label="来龙去脉" onToggle={no} />)}
    {C("BackstoryStep", <BackstoryStep lead="你说" words="把 CI 修好" onClick={no} />)}
    {C("TimeCol", <TimeCol at="2026-11-30T21:00:00Z" text="21:00" />)}
    {C("EditRow", <EditRow label="名字 Name" values={["Ducter"]} editable={true} open={false} onOpen={no} onSave={no} onCancel={no} />)}
    {C("IconBtn", <IconBtn label="关闭 Close" onClick={no}>×</IconBtn>)}
    {C("TrayRow", <TrayRow words="在后台跑 Running in the background" onClick={no} />)}
    {C("Notice", <Notice title="还没连上 Not connected yet" body="连上就发出去。" />)}
    {C("WorkHead", <WorkHead words="改了 3 个文件" failed={0} open={false} onClick={no} />)}
    {C("FileChip", <FileChip name="ws.ts" tail="packages/core/src" onOpen={no} />)}
    {C("KeyHint", <KeyHint words="发送 Send" />)}
    {C("FactPill", <FactPill mark={<span>•</span>} facts={[{ text: "3 个任务" }]} label="任务 Tasks" on={false} onClick={no} />)}
    {C("TaskLink", <TaskLink id="t1" label="修好登录" onOpen={no}>修好登录 Fix the sign-in</TaskLink>)}
    {C("TableRow", <TableRow at={false} selected={false} label="修好登录" onOpen={no}><span>修好登录 Fix the sign-in</span></TableRow>)}
    {C("SelectionBar", <SelectionBar label="选了 2 个 2 picked"><Btn kind="text" label="完成 Done" onClick={no} /></SelectionBar>)}
    {C("KeyCaps", <KeyCaps items={[{ keys: "⌘K", words: "找 Find" }]} />)}
    {C("PluginCard", <PluginCard name="日历 Calendar" art={<span />} char="C" line="所有日历一天看完" foot={<Btn kind="secondary" label="打开 Open" onClick={no} />} />)}
    {C("LookTiles", <LookTiles label="外观 Looks" looks={[{ id: "pebble", name: "Pebble", on: true, vars: {} }, { id: "midnight", name: "午夜 Midnight", on: false, line: "它需要更新的 Ducter", vars: {} }]} stone={<span />} onPick={no} />)}
    {C("TryBar", <TryBar mark={<span />} title="试一下 Try it" note="30 秒后还原" ms={30000} back="还原 Undo" keep="留着 Keep" onBack={no} onKeep={no} />)}
    {C("FindOpener", <FindOpener label="找什么都行 Find anything" keys="⌘K" onClick={no} />)}
    {C("SidebarHead", <SidebarHead name="Mem 发版" folded={false} foldLabel="收起 Fold" onFold={no} onName={no} />)}
    {C("SidebarPlace", <SidebarPlace id="all" name="全部任务 All tasks" n={3} keys="⌘2" glyph={<span />} onOpen={no} />)}
    {C("SidebarRow", <SidebarRow id="task:t1" mark={<span />} title="给 Mem 0.10.134 写发版说明" right="18:10" label="给 Mem 0.10.134 写发版说明" onOpen={no} />)}
    {/* Content: selectable everywhere, a phone included. */}
    {C("Field", <Field value="Ducter" label="名字 Name" onInput={no} />)}
    {C("TextBox", <TextBox value="今天先把 CI 修好" label="说明 Note" onInput={no} />)}
    {C("FindField", <FindField value="登录" label="找 Find" onInput={no} />)}
    {C("NumberField", <NumberField value="20" label="上限 Limit" unit="$" onInput={no} />)}
    {C("CodeToCopy", <CodeToCopy code="8694-B656" label="一次性代码 One-time code" />)}
    {C("AskText", <AskText text="打开 https://github.com/login/device 输入 `8694-B656`" />)}
    {C("CodeChip", <CodeChip text="bun test" />)}
    {C("RenameTitle", <RenameTitle id="d1" name="weyl 的 iPhone" renamable={true} />)}
  </div>
);

const content = (
  <div id="content">
    <p class="empty-line" id="plain">这里还没有任务。No tasks here yet.</p>
    <main class="scroll">
      <div class="msg assistant">
        <div class="bubble" id="bubble">
          <div class="md" id="bubble-md">
            <p>
              我把登录修好了，PR 在 <a href="https://example.invalid/pr/1">#321</a>。I fixed the sign-in.
            </p>
            <div class="code" id="bubble-code">
              <pre>bun test apps/web/test</pre>
            </div>
          </div>
        </div>
      </div>
    </main>
    <div class="select-text">
      <div class="select-card">
        <div class="select-words" id="select-words">我把登录修好了。I fixed the sign-in.</div>
      </div>
    </div>
    <div class="code view fv-code" role="document" id="file-code">
      <div class="fv-block"><span class="tx">export const VIEWPORT = "width=device-width";</span></div>
    </div>
    <div class="fv-doc" id="doc">
      <h1>周报 Weekly</h1>
      <p>这周合并了 12 个 PR。Twelve PRs merged this week.</p>
    </div>
    <div class="tx assistant md" id="transcript">
      <p>Ran the suite: 0 fail.</p>
    </div>
    <textarea id="composer">修好了吗</textarea>
  </div>
);

render(
  <div>
    {controls}
    {content}
  </div>,
  document.getElementById("app")!,
);
(window as unknown as { __ready: boolean }).__ready = true;
