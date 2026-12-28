# DataDreamers のUI仕様

余白とレイアウトの主基準は Microsoft Fluent 2 とする。操作の分かりやすさとアクセシビリティは Apple HIG を参照する。サイトの紺色と水色、Noto Sans JP を使って、公開ページと投稿スタジオの見た目をつなげる。

## 共通ルール

| 項目 | DataDreamers の基準 |
| --- | --- |
| 余白 | 4pxを単位とし、4・8・12・16・24・32・48・64pxから選ぶ。隣り合う操作は12px、フォームの項目間は24pxを基準にする。 |
| ページの左右余白 | 広い画面で32px、900px以下で24px、760px以下で16pxを基本とする。 |
| グリッド | 作品、グループ、投稿編集など既存のグリッドを使い、列間は32・24・16pxを画面幅で切り替える。狭い画面では既存の列数の切り替えを使う。 |
| 文字 | 説明本文とフォーム入力は16px、フォームラベルは14px、セクション見出しは22〜30px。長文の段落は42remを目安にし、行送りは約1.85。 |
| 操作 | 主操作ボタンの最低高は44pxを基準とする。キーボードフォーカスには2pxの輪郭を付け、暗いヘッダーとフッターでは明るい色を使う。 |
| 動き | 動きを減らす設定では共通の自動スクロールアニメーションを無効にする。 |

共通の値と適用先は `src/app/design-system.css` に置く。ページ固有のルールを追加するときも共通値から選ぶ。

## 公式資料の比較

| 公式資料 | 採用した考え方 |
| --- | --- |
| [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 読みやすい文字、見分けやすい操作状態、押しやすい操作領域を優先する。 |
| [Material Design 3](https://m3.material.io/foundations/layout)・[Android公式の補足](https://developer.android.com/develop/adaptive-apps/guides/use-window-size-classes) | 画面幅に応じて余白と列構成を切り替える。 |
| [Microsoft Fluent 2](https://fluent2.microsoft.design/layout) | 4px基準の余白と、近さによって関連性を表す考え方を採用する。 |
| [IBM Carbon](https://carbondesignsystem.com/building-blocks/foundations/spacing/overview/) | 余白を名前付きの共通値にして、同じ用途で使い回す。 |
| [Atlassian Design](https://atlassian.design/foundations/spacing/) | 要素間の余白の繰り返しで、一覧やフォームの視覚的なリズムを揃える。 |
| [Ant Design](https://ant.design/docs/spec/layout/) | 一覧や編集画面で列の境界と揃え位置を明確にする。列数はサイトの既存構成に合わせる。 |
