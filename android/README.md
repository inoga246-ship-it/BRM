# BRM Pace Manager Android版

Webアプリ本体（リポジトリ直下の `index.html` / `css` / `js`）を WebView に埋め込んだ APK。
TWA方式ではないためアドレスバーは表示されない。

## 機能（ネイティブ側）

- 位置情報権限と連動したGPS現在距離取得（アプリ表示時の自動取得含む）
- GPX / KML / KMZ ファイル選択
- コンビニ検索などの外部リンクは外部アプリで開く
- バックアップ書き出しはダウンロードフォルダに保存（`AndroidBridge.saveTextFile`）
- 戻るボタン：メニューが開いていれば閉じる、それ以外はホームに戻る（状態保持）

## ビルド

JDK 17 と Android SDK（platforms;android-34 / build-tools;34.0.0）が必要。Gradleは使わない。

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_SDK_ROOT=/path/to/android-sdk
./build-apk.sh
```

署名キーはリポジトリに含めない（デフォルトは `~/workspace/android-tools/brm-release.keystore`）。
**キーを紛失すると、同じ署名での更新インストールができなくなる**（アンインストール→再インストールが必要になり、アプリ内データも消える）ため、必ずバックアップすること。

APKには過去イベント用のデフォルトデータ（`js/default-data.js` の淡路BRM0711）は含めず、空の状態で起動する。
