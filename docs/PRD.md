# Product Requirements Document (V1)

## Goal
Deliver a one-screen, high-signal dashboard that surfaces the top 5-10 day trade opportunities in US equities every 30 seconds, with conservative and explainable AI-assisted recommendations.

## Primary Users
- Beginner and average day traders
- Small trading teams

## Core Outcomes (90 Days)
- Increase daily active traders
- Reach strong signal accuracy on displayed top-trade set
- Improve retention and paid conversion

## Must-Have Features
1. Top trade feed with 5-10 ranked opportunities
2. Confidence score (0-100), side (long/short), and horizon
3. Reasoning panel with factors that raised/lowered confidence
4. Entry, stop loss, and take profit suggestions
5. News/sentiment linkage per symbol
6. Watchlist and alerting
7. Email auth + subscription basics

## Non-Functional Requirements
- Refresh cadence: <= 30 seconds
- API p95: < 500 ms for read endpoints
- Availability: 99.9% during market sessions
- Full model input/output audit trail

## UX Requirements
- Desktop-first dark mode
- Fast readability from one monitor
- Low clutter cards with top 3 reasons and risk badge

## Compliance Baseline
- Decision-support framing with explicit AI disclosure
- Conservative thresholds and risk caps
- Clear warning language before enabling alerts

