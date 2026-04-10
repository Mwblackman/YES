# AI Trade Ranking Engine (V1)

## Objective
Rank candidate trades conservatively and explain each score in plain language.

## Inputs (0-100 normalized)
- `price_momentum`
- `relative_volume`
- `volatility_quality`
- `technical_alignment`
- `news_sentiment`
- `social_sentiment`
- `community_agreement`
- `historical_success`

## Weights
- price_momentum: `0.18`
- relative_volume: `0.16`
- volatility_quality: `0.10`
- technical_alignment: `0.16`
- news_sentiment: `0.10`
- social_sentiment: `0.08`
- community_agreement: `0.10`
- historical_success: `0.12`

Sum = `1.00`

## Score Formula
Base score starts at `50`.

For each factor:
- contribution = `weight * ((factor - 50) / 50) * 100`
- max positive contribution equals its weight * 100
- max negative contribution equals negative of the same

Raw score:
- `score = 50 + sum(contributions) - penalties`

Final score:
- Clamp to `0..100`

## Conservative Gating Rules
Any of the following blocks a recommendation:
- dollar volume < `2,000,000`
- spread > `35 bps`
- symbol halted

Risk caps and penalties:
- high event risk: confidence cap at `72`
- sentiment divergence > `40`: penalty `8`
- very low community agreement (`<20`) with weak technicals (`<45`): penalty `6`

## Display Rules
- Eligible recommendation threshold: `>= 75`
- Show top 5-10 scored recommendations

## Explainability Output
For each recommendation, return:
1. Factor contributions (+/- points)
2. Top 3 positive drivers
3. Top 2 confidence reducers
4. Triggered risk rules
5. Human-readable summary

