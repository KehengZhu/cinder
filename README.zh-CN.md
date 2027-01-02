<p align="center"><img src="webos/icon-130.png" width="110" alt=""></p>
<h1 align="center">Cinder</h1>
<p align="center">为 LG webOS 电视打造的 Emby 客户端，流畅，有影院感。</p>
<p align="center">
  <a href="https://github.com/KehengZhu/cinder/releases/latest"><img src="https://img.shields.io/github/v/release/KehengZhu/cinder?color=f4622e" alt="最新版本"></a>
  <a href="https://github.com/KehengZhu/cinder/actions/workflows/ci.yml"><img src="https://github.com/KehengZhu/cinder/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/KehengZhu/cinder" alt="MIT 许可证"></a>
</p>
<p align="center"><a href="README.md">English</a> · <b>简体中文</b></p>

![电影页：选中的热门影片占满屏幕，下方是一排海报](docs/images/trending.jpg)

## 特点

- **为遥控器设计。** 所有页面都用方向键、确认键和返回键操作。页面打开后一直保留，切换没有等待。
- **今晚看什么。** 首页先接着看没看完的，再替你挑：“今晚为你推荐”写明推荐理由，还有今日热门 Top 10、片库里新到的好片，以及按心情选。
- **每个媒体库都有自己的推荐。** 打开就能看到这个库里热门、口碑好的和新上线的，左右移动就能换到下一个库，不用先返回。
- **慢慢逛。** 电影页和剧集页一打开就是推荐：热门、因为你看过、分类热门、近期新片和高分佳作，并且只列出你片库里有的。移动焦点就能看到剧照、简介、评分、画质和演员。
- **原画播放。** 直接用电视自己的解码器播放原始文件，从不要求服务器转码。
- **同一作品只显示一次。** 同一部影片有多个清晰度时合并成一项，在版本菜单里选择。
- **中英双语字幕。** 文件同时带中文和英文字幕时，可以上下一起显示。填写密钥后，缺少的可以[在线查找](#opensubtitles-密钥选填)。
- **0.75× 到 2× 倍速，有声音。** 自动选用贴合屏幕刷新率的速度，减少卡顿。
- **常用功能齐全。** 继续观看、接下来播放、自动播放下一集、跳过片头、收藏、搜索、音轨和字幕菜单。界面支持简体中文和英文，可在设置里切换。

| | |
|---|---|
| ![首页](docs/images/home.jpg) | ![详情页](docs/images/detail.jpg) |

<sub>截图来自内置的演示片库，片名和图片都是虚构的。</sub>

## 使用条件

- 系统为 **webOS 25** 的 LG 电视。Cinder 在一台已 root 的 65QNED85T 上开发和测试。更早的 webOS 浏览器内核较旧，不受支持。
- 电视能访问到的 **Emby** 服务器。
- 电视要能安装商店以外的应用：使用 [Homebrew Channel](https://www.webosbrew.org/)，或 LG 免费的[开发者模式](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)。不强制 root，[root 后多出的功能见下文](#root-后多出的功能)。

## 安装

### Homebrew Channel（推荐）

全程在电视上完成，以后有新版本也会在这里提示。

1. 打开 **Homebrew Channel**，进入 **Settings** → **Add repository**。
2. 输入这个地址：

   ```
   https://kehengzhu.github.io/cinder/repo.json
   ```
3. 回到应用列表，打开 **Cinder**，选择 **Install**。

### 开发者模式，配合电脑

不需要 root，也不用命令行。

1. 在 LG 应用商店安装 **Developer Mode**，用免费的 LG 开发者账号登录，打开 **Dev Mode Status** 和 **Key Server**。
2. 在电脑上安装 [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases/latest)（支持 Windows、macOS、Linux），添加你的电视。
3. 从[最新版本](https://github.com/KehengZhu/cinder/releases/latest)下载 `.ipk` 文件。
4. 在 Dev Manager 里打开 **Apps**，选择 **Install**，选中该文件。

LG 的开发者模式会话到期后，通过它安装的应用会被移除。可以用 Dev Manager 续期。

<details>
<summary><b>命令行</b></summary>

需要 [Node.js](https://nodejs.org/)，并且已经在 `ares-cli` 里配置好电视：

```sh
npx -p @webos-tools/cli ares-install --device <名称> app.cinder.tv_<版本>_all.ipk
```
</details>

### 登录

打开 Cinder，输入服务器地址、用户名和密码。地址只写 `192.168.1.20` 也可以，Cinder 会自动尝试 Emby 的常用端口。

要使用多台服务器或多个用户，选**设置** → **添加服务器**。在已保存的服务器上按确认键即可切换，不用再输密码；长按确认键可以移除。

### TMDB 密钥（选填）

在 [TMDB](https://www.themoviedb.org/settings/api) 免费申请 API key 后，会多出华语热门，“今日热门 Top 10”会按 TMDB 每天的榜单排名，根据观看记录做的推荐也会改用 TMDB 的推荐，而不是服务器自带的相似内容。背景图太小的影片，也会换上更大的图。在**设置** → **TMDB API 密钥**里填写。不填时，需要 TMDB 的内容不会显示。

### OpenSubtitles 密钥（选填）

在 [OpenSubtitles](https://www.opensubtitles.com/consumers) 申请 API key，填到**设置** → **OpenSubtitles API 密钥**，播放时的**字幕**菜单里就会出现**在线查找字幕**。Cinder 会查找中文和英文字幕，每种只列出最好的一条，选中的存在电视上。免费的密钥每天可以下载 5 次，已经存在电视上的不会重复计算。

### 更新

在 Homebrew Channel 里打开 Cinder，选择 **Update**。用其他方式安装的，直接装新的 `.ipk` 覆盖即可。两种方式都不用重新登录。

## root 后多出的功能

不 root 也能正常使用。电视已 root 且 Homebrew Channel 的 root 服务可用时，还会有：

| 功能 | 说明 |
|---|---|
| IMDb 评分 | 把 IMDb 公开的评分数据下载到电视，每周更新。没有它时显示服务器自带的评分。 |
| HDR 提亮 | 播放偏暗的 HDR 视频时提亮画面，结束后恢复原设置。默认关闭。 |
| 更平稳的倍速播放 | 以贴合屏幕的速度播放时，暂时为 Cinder 关闭 TruMotion，之后恢复。 |

## 隐私

Cinder 没有统计，没有广告，也不需要额外注册账号。它只会连接：

- **你的 Emby 服务器**，片库的一切都来自这里。登录凭证保存在电视上，密码不保存。
- **Cinemeta**，每天一次，获取推荐用到的公开榜单。匹配在你自己的服务器上完成，不会向它发送任何关于你或片库的信息。
- **TMDB**，仅在你填写密钥后。Cinder 会发送密钥和作品的 TMDB 编号：为了“因为你看过”，是你最近看过或收藏的一部作品；为了换上更大的背景图，是你浏览到的、背景图太小的作品。
- **OpenSubtitles**，仅在你填写密钥后，并且只在你查找字幕，或播放选过在线字幕的影片时。Cinder 会发送密钥、作品的 IMDb 或 TMDB 编号，以及季和集。
- **IMDb**，仅限已 root 的电视，每周一次，下载评分文件。

## 常见问题

| 问题 | 解决办法 |
|---|---|
| “无法连接服务器” | 输入带端口的完整地址，例如 `http://192.168.1.20:8096`，并确认电视在同一网络。 |
| “电视无法播放此文件” | 电视不支持该文件的格式，而 Cinder 不转码。如果有其他版本，换一个试试。 |
| 少了某一行推荐 | 你的片库里这类作品太少，或电视连不上榜单。Cinder 每小时会重试。 |
| Cinder 从电视上消失了 | 开发者模式会话到期了。续期后重新安装。 |

其他问题请[提交 issue](https://github.com/KehengZhu/cinder/issues)，中文即可。

## 开发

```sh
npm ci
npm run dev        # 然后打开 http://localhost:5173/?mock 使用演示片库
npm run package    # 生成 out/app.cinder.tv_<版本>_all.ipk
```

代码结构、装到电视和发布流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

[MIT](LICENSE)。安装包内含 [Inter](https://rsms.me/inter/) 字体（SIL Open Font License）和 [Solid](https://www.solidjs.com/)（MIT）。

本产品使用 TMDB API，但未获得 TMDB 的认可或认证。

Cinder 是独立项目，与 Emby、LG、IMDb、TMDB、OpenSubtitles 没有关联。
