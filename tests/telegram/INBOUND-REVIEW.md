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

## 基础配置待主人确认

本轮范围为入站新增和修改的基础配置。地址和端口相邻，总流量标明 GB，开关与标签同排。基础字段校验在对应字段下显示，修正后即时清除。从设置目录保存遇到字段错误时，显示中文字段名。

候选提交 `2ee3fe9f125bfdd3b01d2236d8764eb88bae54e5` 完成依赖审查、类型检查、构建与 iPhone 14 视口深浅回归。合成数据覆盖启用、备注、部署节点及离线限制、协议适用字段、TCP 与 Unix 套接字端口条件、分享地址、订阅排序及排除、XTLS flow、流量单位、重置周期及重置日、保留用户用量、到期时间及清除。新增请求核对字段值，修改流程核对字段限制、草稿和保存失败后重试。[GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/46791534160)

已逐张检查 390 × 844 CSS px 实图。开关标签 17 px，四行分别为 52、53、53、53 px，有效触控范围均至少 44 × 44 px。主要输入控件高 44 px，距标签 4 px。使用模拟键盘验证滚动、返回和草稿。真机待验。基础配置留在测试分支，待主人确认后进入下一个板块，正式发布仍为 App 26。

- [基础配置浅色图](previews/vela-basic-light.png)
- [基础配置深色图](previews/vela-basic-dark.png)

### 与首页统一上下区域

Vela 手机端后续页面统一采用首页的半透明、模糊、渐变和深浅配色参数，按板块逐个验收。本轮在基础配置采用同一组参数。返回、标题、创建和保存保持原位置，正文滚过上下区域时能透出模糊效果。[Telegram iOS 官方渐变参考](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cfdfcbf10ed5d98d5f07914797e7c19f/submodules/TelegramUI/Components/EdgeEffect/Sources/EdgeEffect.swift#L356)

候选 `b2e8159c80306b817f11c2f6f190c45df3ac036e` 在 390 × 844 CSS px 深浅两套浏览器模拟中通过测试，比较上下渐变、色值和模糊参数，检查滚动时的位置、减少透明度回退、横滑、键盘视口和保存失败恢复。已复看滚动和键盘截图。当前在测试分支，待主人确认，iPhone Telegram 真机待验。[GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/46794359806)

- [浅色滚动截图](previews/vela-basic-edges-light.png)
- [深色滚动截图](previews/vela-basic-edges-dark.png)
