# Vela App 26 入站手机端交接

## 交付范围

以 App 25 完整构建源码为基线。入站列表保留 Vela Logo、顶部滑道和已定的深浅色。概览把流量、入站数量和总量收进同一卡片，下载蓝在左、上传玫红在右。常用卡间距为 12 CSS px。

新增与修改使用设置目录。基础、协议、传输、安全、嗅探和高级按协议显示，分组间可横滑。协议和目标入站选择、多用户详情、协议内高级设置和证书结果都有可返回页面。长列表可以主动搜索。删除、流量重置和服务端失败保留短确认或提示。返回时先收键盘，切页与失败重试保留输入，JSON 修正后立即清除对应错误。

统计、入站详情、规则导入导出、链接导出、克隆目标、附加、分离和分组使用入站自己的页面。部分克隆失败时只重试失败目标。原字段、校验、权限、API 和存储继续使用 App 25 的实现。

## 安全与验证

页面返回和保存由 Vela 处理。Telegram 负责管理员登录验证和 WebView 能力对接。Go 后端、数据库和依赖锁文件沿用 App 25。GitHub Actions 内容权限为只读。浏览器测试与截图使用合成数据，证书结果来自模拟接口。

候选源码为 `5f6d37ced7ff99c604bf48bab40ffef184fc52d0`。依赖审查、TypeScript、前端构建、桥接测试及 iPhone 14 视口深浅两套流程通过。[GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/46711313506)

测量使用 390 × 844 CSS px。统计页标题栏下沿到卡片为 4 px，标题文字行框距品牌栏下沿为 11.375 px，返回区域高 44 px。目录单行 17 px、高度至少 52 px。表单标签 13 px、行高 16.25 px，控件点击高度至少 44 px。浏览器检查覆盖 14 种协议的可见配置页、中文草稿与模拟键盘、横滑、日期、保存失败后重试，以及入站的操作流程。

App 26 二进制已构建。临时 SQLite 实例的回环启动和 Telegram 登录门槛通过检查。安装包以独立测试目录验证了备份、模拟启动失败后的程序及 SQLite 恢复、成功升级和重复执行。iPhone Telegram 真机、中文候选栏及各协议实际连接仍需在使用环境验收。

两组预览的第一排依次是列表、设置目录、统计、详情，第二排依次是协议选择、高级 JSON、证书结果、附加现有用户。

- [浅色预览](previews/vela-app26-inbound-light.png)
- [深色预览](previews/vela-app26-inbound-dark.png)

## 发布与回退

- App 26 已通过原 GitHub 通道发布，发布提交为 `a361a593cb88d37acff2c5b1a444851f9a8ae73d`，升级包 SHA-256 为 `cff677b722a4961a764a86f6e8a5b3938e871b8c8bc31adc7f2a6baa530ad7b0`。从固定提交重新下载，摘要及文件内容一致。[发布提交](https://github.com/smgsp6/Vela/commit/a361a593cb88d37acff2c5b1a444851f9a8ae73d)
- App 25 回退提交为 `4779a7a3b21928d852a8a440b3b16ff6e4a92324`，升级包 SHA-256 为 `564498d6ad1a01be7f0dc352be5f1f568a9322afeaf1fee12b97e5b8daeb7099`。已重下固定版本并核对摘要。升级前的程序与 SQLite 快照由安装器保存在 VPS 上的升级备份目录。[App 25 回退包](https://raw.githubusercontent.com/smgsp6/Vela/4779a7a3b21928d852a8a440b3b16ff6e4a92324/vela-app-upgrade-linux-amd64.sh)
- 上次确认的 VPS 在用版本为 App 25。App 26 VPS 升级与 iPhone Telegram 真机验收待确认。

## REALITY 目标扫描器布局复核

候选提交 `f235159b4338abe2ac4c4c279e35625a291fc95d` 调整手机端输入框与「扫描」按钮。390 × 844 CSS px 的深浅两套截图均已核对。两控件上下对齐、高 44 px、圆角相同，中间留 12 px。输入提示完整，结果卡与控件行间隔 12 px，底部操作同排且点击高度均至少 44 px。

浏览器用模拟键盘视口验证了按钮可见、返回先收键盘、输入保留，并通过合成 API 响应验证原入口。依赖审查、类型检查、构建和入站回归通过。该调整在测试分支，正式发布与 VPS 版本记录见上节。[GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/46788846761)

- [浅色截图](previews/vela-scanner-light.png)
- [深色截图](previews/vela-scanner-dark.png)

## 基础配置和入站操作待主人确认

入站基础配置使用独立的手机界面。目录卡片统一对齐图标、名称、当前值和进入箭头。设置页按用途保留原字段，地址与端口同页，流量额度和重置设置同卡。新建时从协议入口进入单层选择页，点选后回到目录，显示草稿值。编辑已建入站时显示现有协议，保持原权限和规则。Vela 在最终创建或保存时提交草稿。

列表右侧「操作」进入独立操作页。导入和导出各走原接口，启用订阅时可在同一导出目录选择链接类型。重置全部流量保留二次确认。返回目录恢复先前的滚动位置。首页品牌和导航使用的深浅色、模糊、透明度与边缘渐变按实际计算样式核对，键盘打开和减少透明度时采用实底。

候选源码 `b2ff1a91d3c42f65b4a303bee762844a38ba2a91` 仅在 GitHub 测试分支。浏览器使用 390 × 844 CSS px 的 iPhone 14 视口及合成数据。锁定依赖审查、类型检查、构建以及深浅两套浏览器回归通过。验收覆盖键盘、草稿、保存失败恢复、14 种协议及导入、普通链接与订阅导出、重置流程。正式发布仍为 App 26，VPS 版本与 iPhone Telegram 真机待核。[GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/46800589206)


基础配置目录卡片为 68 CSS px，卡距 12 CSS px，名称和副文分别为 17 px 和 15 px。流量页一张卡内的标签和值同排，输入和操作的触控高度至少 44 CSS px。滚到协议列表底部时最后一项离底栏至少 12 CSS px，键盘打开时焦点和操作栏在可见区域。

- [入站操作、基础配置目录和协议选择](previews/vela-iphone14-inbound-navigation.png)
- [监听地址与端口、流量设置和模拟键盘](previews/vela-iphone14-basic-settings.png)

## 协议参数手机端

从入站的「协议参数」进入当前协议的设置目录。账号、密钥、地址、连接、证书、路由和高级设置按协议和已有条件显示。密钥和密码不进入目录摘要。详情使用独立手机控件，完成返回该协议的目录，草稿随整个入站统一提交。回落目标单独选择，WireGuard 密钥、VLESS 加密与 TUIC 证书沿用原有操作和权限。

顶部品牌栏、底部操作栏和键盘处理沿用基础配置已核对的半透明、模糊与渐变参数。卡片高度 68 CSS px，间距 12 CSS px，标题和副文分别为 17 px 和 15 px，编辑控件至少 44 CSS px。

本轮只在测试分支，正式发布仍为 App 26。测试分支的上一轮回退点为 `86f2368a7d36877887b02a84c61067a20f8c7395`，真机和后续传输板块待验。

候选源码为 `9b0e0947e32011ba46abb714df4a14ebe2ad45de`。GitHub Actions 的锁定依赖审查、TypeScript、前端构建和 390 × 844 CSS px 深浅浏览器回归通过。合成数据覆盖 14 种协议的板块显示，逐一打开可用的参数分组，并检查回落目标、密码遮挡与键盘返回、TUIC 超时草稿、端口映射和 HTTP 提交数据。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46814404221)

实图从左上到右下依次为协议参数目录、VLESS 加密、HTTP 账户和 TUIC 高级设置。

- [浅色实图](previews/vela-iphone14-protocol-settings-light.png)
- [深色实图](previews/vela-iphone14-protocol-settings-dark.png)

## 传输手机端

传输目录显示当前方式及适用的连接参数、标头、分离下载、会话、复用、Sockopt 与掩码。短列表直接点选。RAW、mKCP、WebSocket、gRPC、HTTPUpgrade、XHTTP 和 XDRIVE 使用独立手机分组。WireGuard、Tunnel、Hysteria 和 MASQUE 依原条件显示固定传输的设置。重新点选当前方式保留草稿，换一种方式时由原处理器清理不再适用的字段。

连接和 Sockopt 使用手机控件。TCP 掩码、UDP 掩码、QUIC 参数各有独立入口，继续使用原结构化编辑器处理字段、旧格式迁移与校验。XDRIVE 模板保留未完成的草稿，提交前检查 JSON 对象。页首、页尾、阴影和半透明层沿用首页。返回时先收键盘，详细设置页的「完成」返回目录，统一从入站保存。

本轮仅在测试分支，正式发布仍为 App 26。回退点为上一轮协议参数交接提交 `76a94e323b72690af796fff4a1742c3624909686`。VPS 实际版本及 iPhone Telegram 真机待验。

候选源码为 `629de8651bc84e1514a2527f027cfae7099eafb8`。GitHub Actions 的锁定依赖审查、类型检查、构建及 390 × 844 CSS px 深浅浏览器回归均通过。使用合成数据检查七种可选传输、固定传输入口、Sockopt、XHTTP 分离下载、XDRIVE 模板、掩码与 QUIC 草稿、键盘返回和 WebSocket 提交字段。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46816427348)

实图从左上到右下依次为传输方式、XHTTP 目录、WebSocket 连接参数和 XHTTP 分离下载。

- [浅色实图](previews/vela-iphone14-transport-settings-light.png)
- [深色实图](previews/vela-iphone14-transport-settings-dark.png)

### 传输第二版

WebSocket 和 HTTPUpgrade 的主机、路径放在传输页同一张卡，选好方式即可填写。心跳与 PROXY 协议从「连接选项」进入，标头、Sockopt、分离下载和 XMUX 仍按各自用途进入详情。返回和提交沿用入站的草稿流程。

两行设置各占 52 CSS px，标签 17 px，输入区高 44 CSS px。卡片之间保留 12 CSS px。此轮以 `d0a5bf1c6e463b7bf62b1b43d68ef0e5e2b752a2` 为回退点。正式版仍为 App 26，VPS 版本及 iPhone Telegram 真机待验。

候选源码为 `b7c7175d567d57967f56b1cbcec358bb7418eb3d`，已在 GitHub 测试分支通过锁定依赖审查、类型检查、构建和 390 × 844 CSS px 深浅浏览器回归。用合成数据验证了地址直接编辑、重选当前传输和进入详情后保留草稿、切换传输时清理旧字段、先收键盘再返回，以及从传输页直接提交与失败重试。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46818730232)

- [WebSocket 浅色实图](previews/vela-iphone14-transport-inline-light.png)
- [WebSocket 深色实图](previews/vela-iphone14-transport-inline-dark.png)

## 入站常用字段同页编辑

- 基础配置同页编辑启用、备注、监听地址和端口、分享地址策略、流量及重置、到期时间。协议与部署节点进入选择页，订阅分组有独立入口。提交校验失败时可在基础页看到对应字段。
- 协议参数将 HTTP、Mixed、Shadowsocks、Tunnel、TUN、WireGuard 和 MTProto 的常用连接或接口字段放在板块首页。账号、密钥、证书、回落目标与长列表继续用详情页。
- 传输同页编辑 RAW、mKCP、gRPC 和固定传输 Hysteria、MASQUE 的常用参数。XHTTP 的主机、路径和模式放在一张卡，上传参数、分离下载、会话和 XMUX 仍各有入口。WebSocket 与 HTTPUpgrade 沿用第二版。

回退点为 `55e279e8f50abb5f6bdea16bf292fd10c7d02a4b`。正式发布仍为 App 26，VPS 版本与 iPhone Telegram 真机待验。预览仅使用合成数据。

候选源码为 `d5953e92c0c5b5c4d02eb41d1d3b6d0e6c4595a4`。GitHub 测试分支通过锁定依赖审查、类型检查、构建、Telegram 事件测试和 390 × 844 CSS px 深浅浏览器回归。浏览器验证了卡间距 12 CSS px、相应的 17 px 标签与 44 CSS px 控件、自定义分享地址单行、基础字段校验、键盘返回、草稿保留、保存失败与重试，以及基础配置、HTTP 和 WebSocket 的实际请求字段。旧的基础配置详情链接也可打开并返回同页设置。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46822115442)

截图从左上到右下依次为新建入站基础配置、Mixed 协议参数、XHTTP 传输、基础配置滚动后的流量卡。

- [浅色截图](previews/vela-iphone14-inbound-inline-light.png)
- [深色截图](previews/vela-iphone14-inbound-inline-dark.png)

## 安全手机端

主页面同页切换无、TLS、REALITY。Hysteria 和 MASQUE 保持固定使用 TLS。TLS 的 SNI、uTLS 可直接改，证书、握手、对端验证和 ECH 各有入口。证书页可添加、移除、切换路径或内容，也可选择已有证书。切换两种输入保留各自的草稿。

REALITY 的目标、SNI 和 uTLS 同页显示。扫描继续走现有的目标检查和选择页面。密钥、连接选项、Fallback 限速和备用目标各有入口。离开密钥页后再次打开时私钥默认遮挡。限速页按下载、上传顺序显示。握手、ECH、对端验证及备用目标沿用原有专用控件、校验和服务接口。

回退点为 `2eea0b17fed1e9f04376411a0dd0eef8e5edb88e`。正式发布仍为 App 26，VPS 版本和 iPhone Telegram 真机待验。

候选源码为 `5edc1223247fce2f825ea3bcd2eedcd9284c2e39`。GitHub 测试分支通过锁定依赖审查、类型检查、构建、Telegram 事件测试及 390 × 844 CSS px 深浅浏览器回归。覆盖固定 TLS、REALITY 目标校验、密钥重新遮挡、限速顺序及草稿、扫描结果回填、证书路径与内容互切、键盘返回和 TLS 提交字段。所有预览及请求均使用合成数据。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46825481758)

按 Vela 的 `frontend/src/styles/vi.css` 和已验收的传输页核对。深浅两套中，安全及证书页左右和卡间均为 12 CSS px。单行设置为 52 CSS px，双行入口为 68 CSS px，证书输入为 44 CSS px。扫描器标题在 Vela 品牌栏下 11.375 CSS px，输入和扫描按钮同高 44 CSS px、相距 12 CSS px。浏览器模拟键盘开启时，证书输入和底部操作仍可见。

截图从左上到右下依次是 TLS 安全首页、证书、REALITY 安全首页和目标扫描器。

- [浅色截图](previews/vela-iphone14-security-light.png)
- [深色截图](previews/vela-iphone14-security-dark.png)

## 嗅探手机端

「启用」、目标覆盖、「仅元数据」和「仅路由」共用一张卡。HTTP、TLS、QUIC 和 FakeDNS 同排点选，窄屏自动两列。排除的 IP 和域名在同一张卡，可用逗号或回车录入，也可逐项移除。关闭嗅探后页面只显示开关，重新开启可继续上一次编辑。关闭状态的保存请求仍只提交 `enabled: false`。

按 Vela 的 `frontend/src/styles/vi.css` 和已验收的安全页核对。iPhone 14 的 390 × 844 CSS px 深浅视口中，左右边距和卡间距为 12 px，三个开关行高 52 px，设置标签 17 px，点击和输入区域至少 44 × 44 CSS px。本地 Chromium 另核对了中文文本录入、320 px 换行和减少透明度设置。截图只使用合成数据。

回退点为 `84b000af3861a2d29ee8fc0dc804f8d39da0f421`。正式发布仍为 App 26，VPS 版本和 iPhone Telegram 真机待验。

候选源码为 `8e03e6b5cbd2386632f7c6fbedb696c93931d71d`。GitHub 测试分支通过锁定依赖审查、类型检查、构建、Telegram 事件测试和深浅浏览器回归。验证范围包括目标多选、IP 与域名录入和移除、键盘先收再返回、关闭时收起控件，以及开关两种状态各自的提交数据。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46826825924)

截图左侧为开启，右侧为关闭。

- [浅色截图](previews/vela-iphone14-sniffing-light.png)
- [深色截图](previews/vela-iphone14-sniffing-dark.png)

### 嗅探排除项边框复查

排除 IP 和域名的输入框由外层统一绘制边框、底色和聚焦描边。复查两种主题的普通与聚焦状态，确认输入文本与加号都在同一个外框内，左侧边线和四角连续。左右边距及卡间距仍为 12 CSS px，输入与添加按钮可点击区域至少 44 × 44 CSS px。

本次回退点为 `994ccac8b224501b17b14880d172cbb841cba566`。正式发布仍为 App 26，iPhone Telegram 真机和 VPS 版本待核。

候选源码为 `2616611d6566c76eef9b5ab88bfbc9dacecd9760`。GitHub 锁定依赖审查、类型检查、构建和深浅浏览器回归通过。用 390 × 844 CSS px 的合成数据截图核对边线与圆角，测试覆盖内部输入透明、控件位于外框内、聚焦描边、键盘回退和保存。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46829404627)

- [修正后浅色截图](previews/vela-iphone14-sniffing-border-light.png)
- [修正后深色截图](previews/vela-iphone14-sniffing-border-dark.png)

### 嗅探目标覆盖按钮复查

原版 390 CSS px 视口中，FakeDNS 选中时文字距左右内边线各约 5.23 px。按钮现在根据文字宽度分配空间，四个标签都居中，距两侧内边线至少 10 CSS px。选中和取消时保留相同的字号、字重及尺寸，状态由现有背景和边框表示。按钮实测高 44 CSS px，390 和 361 CSS px 视口保持一排，320 CSS px 视口自动排两列。

本次回退点为 `0624bcf4c57d5d2943408555f0010607797c5529`。正式发布仍为 App 26，iPhone Telegram 真机和 VPS 版本待核。

候选源码为 `725bf07499e0ea5e1ac593261fcf82717ba79492`。GitHub 锁定依赖审查、类型检查、构建及深浅浏览器回归通过。测试通过标签文本实际边界测量四个按钮的内边距和居中，核对选中状态变化前后的位置，并跑过排除项、键盘和保存流程。下图为 390 × 844 CSS px 浏览器合成数据实图。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46830711540)

- [修正后浅色截图](previews/vela-iphone14-sniffing-targets-light.png)
- [修正后深色截图](previews/vela-iphone14-sniffing-targets-dark.png)

### 入站手机端按钮文字垂直对齐复查

原深浅截图中，嗅探按钮的 HTTP、TLS 和 FakeDNS 字形上方约 14 px，下方约 18 px。将四个按钮的标签垂直居中，并使用支持字形边界的浏览器按大写字高与基线对齐。协议与传输选择页的文字和勾选标记也统一上移 1 CSS px，保留行高及点击区域。

最终候选用本地 Chromium 的 72 张深浅截图复查了入站列表、操作页、基础配置、协议、传输、安全、嗅探及高级配置回归。共量了 314 个可见文字按钮实例，另目视核对了 18 个处于半透明区域或像素对比不足的实例。协议和传输选择列表的上下留白差最大值从 6 CSS px 降到 4 CSS px。嗅探还核对了 320 CSS px 两列布局和 FakeDNS 选中、取消时的文字位置。

回退点为 `c5b51bbc54a06e383a30e7178b85c95244a4b02a`。当前修正保存在测试分支。正式发布仍为 App 26，VPS 版本和 iPhone Telegram 真机待核。

最终候选源码为 `1d04846abc60e4fd9960abc9db24a532e71c3a5b`。GitHub 锁定依赖审查、类型检查、构建及深浅浏览器回归通过。390 × 844 CSS px 的 GitHub Chrome 实图中，HTTP、TLS 和 FakeDNS 的上下留白均为 16 px，QUIC 为 16 px 和 14 px，包含字母 Q 的下伸笔画。回归同时校验左右内边距、选中前后位置、排除项输入框、键盘和保存流程。测试产物包含协议、传输选择页及其他入站回归截图。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46832719591)

- [嗅探浅色截图](previews/vela-iphone14-sniffing-labels-light.png)
- [嗅探深色截图](previews/vela-iphone14-sniffing-labels-dark.png)

## 高级配置手机端

「编辑范围」和 JSON 编辑框在同一页。按协议提供全部、设置、传输和嗅探范围。切换范围或暂时退出页面时保留草稿。无效 JSON 在编辑框下方提示，保存时拦截提交，并预选有错误的范围。现有的字段解析、校验和提交接口继续使用。

390 × 844 CSS px 深浅视口中，左右边距与卡间距为 12 CSS px，范围设置行高 52 px，选择控件高 44 px。页首与底栏的半透明、模糊及渐变按首页计算样式核对。模拟键盘打开时，编辑框收短，错误提示和底部操作完整可见。首次返回先收键盘，编辑框随后恢复高度。

候选源码 `40fc6e71c454bd5e0e08a8125fbdbae1fc149267` 已通过 GitHub 锁定依赖审查、类型检查、构建、Telegram 事件测试和深浅入站回归。测试使用合成数据，核对草稿保留、JSON 对象校验、失败恢复及保存请求。回退点为 `3892485793f5374232d1391a42b00af74f6cd5c6`。此轮仅在测试分支，正式发布仍为 App 26，VPS 版本与 iPhone Telegram 真机待核。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46834819099)

- [高级配置浅色截图](previews/vela-iphone14-advanced-light.png)
- [高级配置深色截图](previews/vela-iphone14-advanced-dark.png)

## 入站整体复核

每条入站的「更多」进入独立页面，普通操作和删除操作各在一组。编辑、导出、详情、克隆和用户操作继续使用原来的页面与数据逻辑。删除和重置保留确认。节点筛选进入独立选择页，节点较多时可搜索，返回后保留入站列表里的搜索词。批量删除的计数和请求只包含当前可见且已勾选的入站。合成请求测试核对了取消时不发请求，确认时只发送可见记录的编号。

在 390 × 844 CSS px 深浅视口检查左右边距、卡间距、标题及安全区。「更多」两组之间和左右各留 12 CSS px，操作行高 52 px，文字 17 px。滚到底时最后一项和渐变边缘至少相隔 12 CSS px。本地 Chromium 另外验证了减少透明度开启时的底部安全区，及节点搜索先收模拟键盘再返回。

候选源码为 `b75d0ef7225033b1b2b98130c57b1b1c0f9cadd6`。已核对源码可回退到 `7d62743669638da4d4da67fa2e2c0cc44d1b24ed`。正式发布记录仍为 App 26 的 `a361a593cb88d37acff2c5b1a444851f9a8ae73d`。VPS 最后确认 App 25，iPhone Telegram 真机和中文系统候选栏待验。

GitHub 测试分支的锁定依赖审查、类型检查、构建、Telegram 事件测试和深浅入站回归已通过。回归覆盖新增和修改、14 种协议可用的设置板块、草稿和保存失败后的重试，以及导入、导出和列表操作。截图及接口请求使用合成数据。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46837917334)

两组截图从左至右为「更多」初始状态、滚到底的状态、节点筛选。

- [入站复核浅色截图](previews/vela-iphone14-inbound-list-review-light.png)
- [入站复核深色截图](previews/vela-iphone14-inbound-list-review-dark.png)

## 入站顶部与底部半透复核

顶部沿用首页的 Vela 品牌栏、模糊和渐变。基础、协议、传输、安全、嗅探、高级设置及导入、导出、克隆和用户操作页的底栏共用首页的半透底色、模糊和渐变参数。没有底栏按钮的页面沿用页面底部渐变，滚到底时预留安全区。模拟键盘打开时底栏改为实色，避免输入内容与按钮相叠。系统启用减少透明度时，上下栏显示实色。

本地 Chromium 用 390 × 844 CSS px 的深浅视口核对了导入页正常、模拟键盘和减少透明度三种状态。测试分支候选为 `304d441483a74bb83b4da603f46b9994f90ecd5c`，已验证源码可回退到 `135086fb33c2701adee84fa90b2124afe05fbf94`。正式发布仍为 App 26 的 `a361a593cb88d37acff2c5b1a444851f9a8ae73d`，VPS 最后确认 App 25，iPhone Telegram 真机待验。

GitHub 已通过锁定依赖审查、类型检查、构建、Telegram 桥接测试和 390 × 844 CSS px 深浅入站回归。逐页读取顶部模糊、渐变及底栏透明底色、模糊和渐变，与首页的计算样式对照。截图使用合成数据，从左至右是基础配置、导入规则和附加现有用户。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46840337221)

- [入站半透浅色截图](previews/vela-iphone14-inbound-glass-light.png)
- [入站半透深色截图](previews/vela-iphone14-inbound-glass-dark.png)

## 入站 App 27 发布与验证

Linux amd64 版本 `dev+velapp27` 从已验证的 App 26 后端和最新入站源码 `304d441483a74bb83b4da603f46b9994f90ecd5c` 构建。沿用 App 26 的升级脚本，更新版本和内置二进制校验值。[深浅浏览器回归](https://github.com/smgsp6/Vela/actions/runs/46840337221)

- 候选包 SHA-256 为 `2b6034cb4a4a69b27c92ad422690193b11c4ef572d4dd67bc01988ea28155b8e`。内置二进制 SHA-256 为 `680c491926679080ae12f58ed7da63b9c3b895b9ac11bad994875a90b97d6f04`。
- 在非 root 的临时环境分别从 App 25、App 26 演练。模拟 systemd 启停，核对损坏包在停机前被拒绝，启动失败后自动恢复原程序和 SQLite，成功升级后保留原程序与数据库快照，再跑一次直接返回已是当前版本。
- 用真实候选二进制在仅回环的 HTTPS 实例启动两次，分别读取由 App 25 和 App 26 创建的合成 SQLite。两次都能读取原入站，数据库完整性检查通过。Telegram 测试签名、管理员白名单、CSRF、重复使用同一启动凭证的拒绝，以及登录后的入站接口均通过。Go 模块摘要与会话、登录相关测试通过。

App 27 已在原通道 `vela-app-preview-2026-11-30` 发布，固定提交为 `aaa1593837a8be758f68d7f52a719ef093697c30`。从该提交重新下载升级包和校验文件，核对 SHA-256、包内程序和 `dev+velapp27` 版本均一致。[发布提交](https://github.com/smgsp6/Vela/commit/aaa1593837a8be758f68d7f52a719ef093697c30)

VPS 最新已确认版本为 App 25。App 27 的 VPS 升级、iPhone Telegram 真机和系统键盘待验。升级时的自动回退使用当次备份的程序与数据库。App 26 的固定回退包已重新下载并核对 SHA-256。[App 25 回退点](https://github.com/smgsp6/Vela/commit/4779a7a3b21928d852a8a440b3b16ff6e4a92324) · [App 26 回退点](https://github.com/smgsp6/Vela/commit/a361a593cb88d37acff2c5b1a444851f9a8ae73d)

## 入站入口与操作栏本地预览

「全部入站」、放大镜与批量选择在同一组，高度 44 px。标题左缘与下方独立入站卡片的文字对齐。搜索默认收起，点开后筛选列表，关闭恢复完整列表。整行进入当前入站，启用开关和详情放在该入站页面。全局操作区分规则导入、连接与订阅导出、流量管理。单条入站分为配置与流量、分享、用户和维护，重置和删除继续经过确认。

本地 Chromium 使用 390 × 844 CSS px 的模拟 Telegram 视口和合成数据，深浅两套均测得底栏距左 20 px、高 64 px、宽 350 px。导入与基础配置的左右普通按钮实测同字体、字号 15 px、字重 600、行高 18.75 px，同主题下文字颜色一致。已核对搜索展开与关闭、批量选择、单条展开、编辑、入站信息的下一级、流量、导入导出、四条用户操作入口和本地克隆／删除确认的返回路径。模拟键盘打开时，返回先收键盘并保留输入。

本轮为本地预览，当前发布包与 VPS 版本未改动。GitHub 验证与 iPhone Telegram 真机验收待完成。

## App 28 发布与验证

App 28 包含紧凑的入站列表标题、点开才显示的搜索、独立入站卡片、按任务组织的操作页和统一的半透明功能栏。当前操作页返回、右滑和键盘回退继续沿用同一交互规则。

源码为 `fb011973c277be068f39252272e6865d14723628`。GitHub Actions 的锁定依赖审查、类型检查、前端构建、Telegram 桥接和 iPhone 14 尺寸的深浅浏览器回归已通过。回归截图与接口调用使用合成数据。[验证记录](https://github.com/smgsp6/Vela/actions/runs/46857852468)

Linux amd64 的 `dev+velapp28` 已在原通道 `vela-app-preview-2026-11-30` 发布，固定提交为 `a384a2853f60e4ff98abe91e5518949803e25be9`。重新从固定提交下载后，包 SHA-256 为 `a4f0392f49360e81eb6be093f2198a53194998239deefff1f9699f01cf39f2fd`，内置二进制 SHA-256 为 `ef872f7b81736161999c38cbe4a8f46700fa0f56665ce9dd47514a597b93812c`，运行 `-v` 返回 `dev+velapp28`。[发布提交](https://github.com/smgsp6/Vela/commit/a384a2853f60e4ff98abe91e5518949803e25be9)

在隔离环境分别从 App 25、26、27 测过包校验拒绝、程序和数据库备份、启动失败自动恢复、成功升级及重复升级。用 App 25、26、27 创建的合成 SQLite 分别核对了实际 App 28 的回环 HTTPS 启动、Telegram 登录及入站读取。App 27 固定回退包重新下载校验通过。VPS 升级和 iPhone Telegram 真机验收待确认。[App 27 回退提交](https://github.com/smgsp6/Vela/commit/aaa1593837a8be758f68d7f52a719ef093697c30)

## App 28 后的入站手机端修订

重做范围按列表、每层子页、每个确认框和返回路径逐项核对。对应入口仍能打开旧布局时，该项不能算完成。逐页查看深浅图，并核对键盘打开和关闭、取消、确认以及失败后的状态。

点单条入站卡片进入详情，在底部同一层可以点「克隆」或「删除此入站」。删除前明确显示当前入站名称。列表里的「操作 → 批量管理」处理勾选的入站，退出入口是底栏的「完成」。关闭的搜索只显示放大镜，展开时占用同一行。

390 × 844 CSS px 的浏览器回归实量列表工具栏高 52 px，搜索与操作的触控高度均为 44 px，入站卡片高 68 px。展开、关闭搜索和模拟键盘变化时，品牌栏、流量卡、列表起点及滚动位置没有位移。新增和修改入站共用卡片目录，单行 52 px、字号 17 px、卡片间距 12 px。编辑页底栏的「返回」和「保存」同高同基线。

克隆、单条删除、批量删除、删除全部用户、单条流量重置和全局流量重置均使用同一套手机端确认框。回归使用合成数据验证取消不提交，以及确认时的请求目标。安全配置中的两处确认也接入共用组件。

列表「操作」与「全部入站」采用同一字号、字重和文字色，触控高度仍为 44 px。全局操作和单条详情共用 52 px 设置行、17 px 文字、18 px 卡片圆角和 12 px 卡片间距。导入和导出使用同一套文字区与半透明底栏。导出底栏的返回、下载和复制按同一字号、字重、颜色与高度核对。

样式候选为 `c1429e631b59f0fb50f1fb71924095b2170d617b`。已查看本地深浅截图，并用 Chromium 和合成链接核对两种主题下的导出文件内容及剪贴板内容。[GitHub 测试记录及截图](https://github.com/smgsp6/Vela/actions/runs/46880315624)

本轮使用测试分支。App 28 固定发布提交可作为回退点，iPhone Telegram 真机待验。[App 28 发布提交](https://github.com/smgsp6/Vela/commit/a384a2853f60e4ff98abe91e5518949803e25be9)

## 入站到期时间复查

新增和修改共用「基础配置」里的到期时间。日期值由 Vela 在输入框内垂直居中显示，右侧清除键独立对齐。日期区继续响应系统选择器，原生弹层的定位由系统处理。选择或清除只更新表单草稿，创建或保存才把 `expiryTime` 毫秒时间戳写入入站记录，`0` 表示永不过期。台式界面的日期控件未纳入本次变更。

候选 `e372f6312269f0d9ad3dec8c23c59242db06b15e` 已通过依赖审查、构建和深浅浏览器回归。截图检查覆盖空值提示、日期文本与清除键对齐、焦点和点击区域，合成数据测试核对创建与修改请求。iPhone Telegram 的系统弹层仍需真机检查。App 28 发布包保持原版本，可用本轮前的测试源码 `5a0e913` 回退日期显示变更。[测试记录和深浅截图](https://github.com/smgsp6/Vela/actions/runs/46882086271)

## Vela 红色和横排流量规范

深浅主题的页面红色、非离线告警和危险操作统一使用 `#F5527D`。首页四个资源圆环超过 50% 时用同一玫红。离线状态及明确的离线提示使用 `#EF4444`。首页 TCP 继续使用 `#F5527D`。横排流量始终按下载、上传排列，图表图例、列标题、箭头和数值顺序保持一致。下载蓝为 `#1677FF`。

候选 `86f7a7fbb3f055d9cccc5d7ee943b6a7a8aa4d61` 已通过依赖审查、前端构建和深浅浏览器回归。合成数据检查了高用量圆环、离线状态点、保存失败图标、删除确认和首页横排顺序。可回退到 `bcedd0a`。正式发布仍为 App 28，iPhone Telegram 真机待验。[测试记录和深浅截图](https://github.com/smgsp6/Vela/actions/runs/46885229415)

## 首页与系统历史的连接数配色

首页「连接数」和「系统历史 → 连接数」共用 TCP 与 UDP 的色值。TCP 使用玫红 `#F5527D`，UDP 使用当前主题的辅助文字灰。深浅浏览器检查从首页操作菜单进入实际历史页，以合成采样比较两处图例颜色，保存历史图表截图。此改动在测试分支，可回退到 `308337c`。正式发布仍为 App 28，iPhone Telegram 真机待验。

候选 `a15449b69c088b398038058a4458eec0662c440f` 已通过本地类型检查、构建和 390 × 844 CSS px 的深浅 Chromium 回归。[GitHub 测试记录和截图](https://github.com/smgsp6/Vela/actions/runs/46886643051)

## 蓝色用途与 API 文档保护

下载、常态资源圆环和蓝色数据曲线共用 `#1677FF`。交互提示、链接和蓝色选中态用深色 `#58A6FF`、浅色 `#245E94`。日志时间、蓝色只读标签和辅助信息用深色 `#8AAAC7`、浅色 `#506A80`，标签搭配低饱和底色。可点击的蓝色标签沿用交互色。

API 文档不参与面板配色调整。文档样式恢复到 `bcedd0a`，独立的组件主题保留该版本的默认色。回归使用合成 OpenAPI 文档比较深浅主题的文档链接、删除方法标签及组件链接色。可回退到 `631284e`。正式发布仍为 App 28，iPhone Telegram 真机待验。

候选 `c4b2f8d424ea000ab1b8e31674cad02c2901981c` 已通过依赖审查、构建和 390 × 844 CSS px 的深浅浏览器回归。另用合成文档和改色前构建对照了 API 文档的链接、DELETE 标签、组件链接与错误色，计算样式一致。[测试记录和截图](https://github.com/smgsp6/Vela/actions/runs/46888769277)

## 手机端传输与安全深层表单重做

沿用 Vela 的 `frontend/src/styles/vi.css` 和手机端设置页的卡片、开关、表单与页脚。TCP 掩码、UDP 掩码及 QUIC 参数的手机界面改用 Vela 控件，复用掩码类型、字段注册、兼容迁移和校验。掩码添加与删除图标按钮采用直径 44 CSS px 的圆形触控区。桌面和上游共用配置仍经过原有业务逻辑。

TLS 的握手设置、对端验证和 ECH，以及 REALITY 的连接选项、检测结果和「保持 REALITY 可用」采用手机端布局。对端哈希可换行，两个取哈希操作在输入区域下方。ECH 的预设、长配置、预览、生成和覆盖确认都在卡片内。REALITY 可用性说明左右各留 14 CSS px，页面标题只显示一次。

测试用合成数据覆盖 390 × 844 CSS px 深浅主题、掩码按钮尺寸、错误提示、列表添加与移除、ECH 覆盖确认与取消、哈希换行、配置草稿及逐层返回。用测试分支复核，可回退到 `e2a3f7e3c331a44c63e352e3df4c0ebd8f84c2da`。本轮候选未发正式版，VPS 版本和 iPhone Telegram 真机仍待验。

候选 `69a87cc10bdf911ee3ca0e6e48660f0da29b8191` 的依赖审查、类型检查、前端构建、Telegram 事件测试和深浅入站回归均已通过。本地 Chromium 也复核了 320 CSS px 窄屏的传输和 TLS 改动。[GitHub 测试记录与截图](https://github.com/smgsp6/Vela/actions/runs/46892405424)

## App 29 发布与验证

Linux amd64 版本 `dev+velapp29` 已发布到原通道 `vela-app-preview-2026-11-30`。前端和语言文件来自通过深浅浏览器回归的源码 `69a87cc10bdf911ee3ca0e6e48660f0da29b8191`，后端沿用 App 28。发布包含入站深层传输与安全页面、移动端确认和返回、到期时间显示，以及已经验过的面板配色调整。[测试记录](https://github.com/smgsp6/Vela/actions/runs/46892405424)

发布提交为 `0a67380561899f161a415a0fc276612f6d42489f`。从该提交重新下载升级包和校验文件，逐字节核对，包 SHA-256 为 `ff142967a5d2677c51779cb7b6d0e49e4f3ed9165812351aa336332d9f528c19`。内置程序 SHA-256 为 `1799cfbf61feeb1b663c7fc24daada51931b8fbe09d271e92d35a1878dbe1f76`，版本输出为 `dev+velapp29`。[发布提交](https://github.com/smgsp6/Vela/commit/0a67380561899f161a415a0fc276612f6d42489f)

锁定依赖审查、前端构建、Go 模块摘要和会话及控制器测试通过。分别用 App 25、26、27、28 的合成 SQLite 演练了损坏包拒绝、程序与数据库备份、启动失败回退、成功升级和重复执行。实际 App 29 二进制通过回环 HTTPS、Telegram 登录、入站读取和 SQLite 完整性检查。可回退到经重新下载校验的 App 28。VPS 升级及 iPhone Telegram 真机待验。[App 28 回退点](https://github.com/smgsp6/Vela/commit/a384a2853f60e4ff98abe91e5518949803e25be9)

## 手机端入站校验与失败提示重做

入站编辑器标题下的旧错误文字已替换为「检查配置」卡片。移动端完整列出校验项，玫红 `#F5527D` 用于图标，详情可换行。从基础配置点击 Hysteria 的缺证书或缺私钥项，可进入「安全 → 数字证书」并定位对应字段。补齐一项后只清掉该项，两个字段补齐后卡片收起。现有校验与提交规则继续生效。

创建、保存、导入、克隆和用户关联操作的手机端请求失败复用 Vela 提示弹窗。编辑失败可关闭或重试并保留草稿及滚动位置。390 × 844 CSS px 深浅浏览器回归使用合成数据复现了 Hysteria 双项校验、逐项修复、逐层返回、地址及 JSON 校验、创建重试和相关操作失败。依赖审核、类型检查、构建和 Telegram 桥接测试通过。

测试源码为 `bca2f417f2d771f24649a57f7477fa8a11554c5a`，测试分支回退点为 `23b147c5cd16d547bb72531177d6fe80b213fbd0`。正式包仍为 App 29，iPhone Telegram 真机待验。[测试记录与截图](https://github.com/smgsp6/Vela/actions/runs/46903681113)

## App 30 发布与验证

Linux amd64 版本 `dev+velapp30` 已发布到原通道 `vela-app-preview-2026-11-30`。前端和语言文件来自 `bca2f417f2d771f24649a57f7477fa8a11554c5a`，后端沿用 App 29。包括入站「检查配置」卡片、证书和私钥的逐项定位，以及手机端保存和相关操作的失败提示。[深浅回归与截图](https://github.com/smgsp6/Vela/actions/runs/46903681113)

发布提交为 `f5fa1647e86ff095ae9a94ba0b2c06af1f7197a8`。从固定提交重新下载了升级包与校验文件，并与候选包逐字节核对。升级包 SHA-256 为 `e74eb9aee1e4c2dce7d3a46ec35c35113bd86d7aef4ee10071638fdb7d4edf52`。内置程序 SHA-256 为 `01b345dbc7def42c30787f28ad7c06c4dcb5785f67d2daf48b3074ceb098a04c`，版本输出为 `dev+velapp30`。[固定发布提交](https://github.com/smgsp6/Vela/commit/f5fa1647e86ff095ae9a94ba0b2c06af1f7197a8)

依赖审核、构建、Go 模块摘要与会话及控制器测试均通过。分别从 App 25 至 29 在隔离环境验证了损坏包拒绝、程序及 SQLite 备份、启动失败后自动恢复、升级成功与重复运行。实际 App 30 二进制通过回环 HTTPS、Telegram 登录、入站读取和 SQLite 完整性检查。App 29 可作为固定回退包，已重新下载并校验摘要。VPS 升级和 iPhone Telegram 真机验收待确认。[App 29 回退点](https://github.com/smgsp6/Vela/commit/0a67380561899f161a415a0fc276612f6d42489f)

## 入站列表双卡布局与批量返回

列表首行并排两张卡。左卡占可分配宽度的三分之二，放「全部入站」和放大镜。右卡占三分之一，整张卡可点进「操作」。390 × 844 CSS px 视口中，两卡分别宽 236 px 和 118 px，高 52 px，卡间与首条入站之间各留 12 px。搜索在左卡内展开，展开及模拟键盘出现时，卡片与列表起点保持原位。320 CSS px 也维持此比例。

空列表仍能从「操作」进入「导入入站规则」。批量模式的底栏提供「返回」，右滑执行同一动作并留在入站页。全选与单条的复选框和文字各自对齐，删除最后一条后退出批量模式。

候选源码为 `ea9d5c1c26ce62adaef92394c3f30709e535f95c`。本地 Chromium 使用合成数据验证深浅布局、搜索、模拟键盘与窄屏。正式通道仍为 App 30，iPhone Telegram 真机待验。整轮改动的测试分支回退点为 `86c4af82a63ba34e9e0e493422076b9760d4013e`。[GitHub 测试记录](https://github.com/smgsp6/Vela/actions/runs/46916974382)

截图上排为默认状态，下排为搜索展开，左浅右深。[iPhone 14 视口预览](previews/vela-iphone14-inbound-two-cards.png)

### 等宽试排

测试分支增加 1∶1 候选，保留上面的 2∶1 截图和源码以便比较。390 CSS px 视口中两张卡都宽 177 px、高 52 px，分界位于页面正中，卡距 12 px。左卡标题与放大镜成组居中，右卡「操作」居中。深浅 Chromium 在 390 和 320 CSS px 验证了搜索展开、操作卡位置和列表位置，无横向溢出。

等宽候选 `a2b109e3f4bab59777913d65e0f84218c5f8314b`。正式通道为 App 30，等宽试排待主人确认及 iPhone Telegram 真机验收。[GitHub 测试记录](https://github.com/smgsp6/Vela/actions/runs/46917766995)

截图左列为 1∶1，右列为 2∶1。上浅下深。[两版对比](previews/vela-iphone14-inbound-layout-comparison.png)

## App 31 发布与验证

主人已确认入站列表采用 1∶1 等宽双卡。Linux amd64 升级包 `dev+velapp31` 已发到原通道 `vela-app-preview-2026-11-30`。左卡为「全部入站」和放大镜，右卡为「操作」。空列表仍可导入规则，批量管理的底栏返回和右滑都回到普通入站列表，全选与单条选择对齐。前端取自 `a2b109e3f4bab59777913d65e0f84218c5f8314b`，Go 后端沿用 App 30。[深浅回归和 Telegram 事件测试](https://github.com/smgsp6/Vela/actions/runs/46917766995)

发布提交为 `22d00cfeab8ea69df6dac2c8e3b953eda068047b`。从固定提交重新下载并与候选包逐字节核对，升级包 SHA-256 为 `24a8a457c544ab43735b23b99ed677195c7e33afdb0b54a6325c7cfd190a0983`，内置程序 SHA-256 为 `75667faee7e366e88f961767d6d21552355fe54fccb0b8b7c07272d707308b8d`，版本输出为 `dev+velapp31`。[固定发布提交](https://github.com/smgsp6/Vela/commit/22d00cfeab8ea69df6dac2c8e3b953eda068047b)

锁定依赖审查、类型检查、构建、Go 模块验证和会话及控制器测试通过。隔离环境中从 App 25 至 30 验证损坏包拒绝、程序及 SQLite 备份、启动失败自动恢复、升级成功及重复运行。使用 App 30 初始化的合成 SQLite 验证 App 31 的回环 HTTPS、Telegram 登录和防重放、入站读取、等宽布局的嵌入 CSS 以及 SQLite 完整性。固定 App 30 回退包已经重下校验。VPS 升级及 iPhone Telegram 真机待验。[App 30 回退点](https://github.com/smgsp6/Vela/commit/f5fa1647e86ff095ae9a94ba0b2c06af1f7197a8)

## 入站双卡图标统一

等宽双卡的标题前均使用线形图标。「全部入站」使用列表图标，「操作」使用滑杆图标。两枚图标同色、同为 16 CSS px，距文字 6 px，垂直居中。放大镜是独立的 44 × 44 CSS px 搜索入口。搜索打开后，右卡和列表起点保持原位。

候选源码 `ba5d9a2dffdb2dc70e66f20ac0157ed8957d4bcc`。用合成数据检查了 390 × 844 CSS px 的深浅 Chromium 视口，并核对 320 CSS px 下的完整文字。正式通道仍为 App 31，VPS 和 iPhone Telegram 真机待验。测试分支回退点为 `0773ecb`。[GitHub 回归](https://github.com/smgsp6/Vela/actions/runs/46923262088)

截图上排 390 CSS px，下排 320 CSS px，左浅右深。[双卡图标预览](previews/vela-iphone14-inbound-card-icons.png)

## 批量管理返回入站操作

「批量管理」从「入站操作」打开独立路由。点底栏「返回」、右滑或浏览器返回，都回到进入批量管理前的同一个「入站操作」历史记录。再返回才回普通入站列表。重新进入时清空上次勾选，删完最后一条也回「入站操作」，仍可导入规则。

候选源码 `5b44644f035e05b8cd0c4149d448d7d4e57d40a7`，测试分支回退点 `9b4da2c58d16396a5f37bd4eac7891afd712735e`。在 390 × 844 CSS px 的深浅 Chromium 视口中，用合成数据复现旧版直接回列表，验证新版本的三种返回方式、重新进入和原历史记录。GitHub 回归包含路线、删除确认和空列表，截图随运行保存。[测试记录与截图](https://github.com/smgsp6/Vela/actions/runs/46928981981)

依主人确认，双卡图标与批量返回并入下次发版。正式通道仍为 App 31，升级及 iPhone Telegram 真机复验待发布后进行。

## App 32 合并发布

入站双卡图标和批量管理返回已随用户板块合发。VPS 升级和 iPhone Telegram 真机待验。[App 32 发布、校验和回退记录](CLIENTS-REVIEW.md#app-32-合并发布)
