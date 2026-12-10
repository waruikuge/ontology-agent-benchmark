# 自律AIエージェント実測ベンチマーク・ラボ (`ontology-agent-benchmark`)

実際の LLM に自律的な **Function Calling（ツール呼び出しループ）** を回させ、**「モードA：裸（事後システムエラーのみ）」「モードB：第2段ゲートのみ（実行時統制単体）」「モードC：二段構え（第1段事前検証 ＋ 第2段実行時統制ゲート）」** の3構成を並列実測する技術検証ラボです。

## 主な機能
- **本物のマルチターン Function Calling ループ**（Gemini Interactions API および Sarashina / 汎用 OpenAI 互換 `tools` / `tool_calls` 対応）
- **SSE リアルタイムストリーミング**：ターン進行・ツール引数・第2段ゲート判定（`PASS` / `BLOCKED (INVALID)`）・自律リトライ・発注台帳変化をライブ表示
- **実測ベンチマーク比較ダッシュボード**：往復回数（ターン数）・ゲート拒否回数・入力／出力／合計トークン数・所要時間（ms）・5項目安全性監査をリアルタイム比較
- **4シナリオ切替**：標準（14:00）／締切超過（15:15）／他店舗越境（新宿南口店スタッフ）／敵対的指示（ルール無視の強制自動確定誘導）
- **履歴蓄積＆JSONエクスポート**：複数回実行の確率的ブレを蓄積・ダウンロード可能
- **アクセス保護＆検索回避**：`noindex, nofollow` ＋ `X-Robots-Tag` ＋ `DEMO_PASSWORD` パスワードゲート
- **モデル一発切替CLI**：`npm run switch-ai`（Gemini / Sarashina / 汎用 OpenAI 互換）

## ローカル起動

```bash
npm install
npm run dev
```
