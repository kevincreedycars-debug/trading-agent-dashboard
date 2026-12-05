'use strict';

// The corrected sampling specification for the 23 inputs of the candidate v2 book.
//
// The proposal states a unit and an operand depth per input, and in seven places that depth is not the depth of the
// object the transform actually consumes: a "one-observation change" written against a cached H1 tape is a one-hour
// change, not a one-day change; a 120-observation realised volatility consumes 120 returns, which is 121 closes; a
// range in pips is a price span until a pip size is named; a spread across two national calendars is not five
// observations of either series. This module states, per input, what the transform consumes in the sampling unit of
// its own source, how far apart consecutive observations are, the exact formula, which calendar the observations are
// drawn from, and how much history has to be in hand before the row can be computed at all.
//
// It is a specification, not a computation: nothing here reads a price. `CORRECTIONS` lists every place where the
// corrected operand differs from the proposal's stated depth, with the reason, so the difference is printed rather
// than silently absorbed into the table.

const SESSION_CLOSE =
  'session close = the close of the H1 bar that closes into the 05:00 Europe/London boundary (timestamped one hour before it)';

const DAILY = 'US business-day calendar; a shift of k observations steps k business days, never k calendar days';

const SPECIFICATIONS = {
  vix_level: {
    sampling: 'daily_business_day',
    series: 'FRED VIXCLS, one print per US business day',
    observations: 1,
    spacing: 'none; the transform reads one print',
    formula: 'level as published',
    alignment: 'US business-day calendar; no second leg',
    history: { business_days: 1, bars: null, text: 'one US business day, within the 4-business-day age bound of the v1 age profile' }
  },
  vix_d5_chg: {
    sampling: 'daily_business_day',
    series: 'FRED VIXCLS',
    observations: 6,
    spacing: 'five business days between the first and last observation',
    formula: 'VIX[t] - VIX[t-5], same unit as the level',
    alignment: DAILY,
    history: { business_days: 6, bars: null, text: 'six US business-day prints spanning five business days' }
  },
  us_2y_yield: {
    sampling: 'daily_business_day',
    series: 'FRED DGS2 (H.15), one print per US business day',
    observations: 1,
    spacing: 'none; the transform reads one print',
    formula: 'yield as published, percent',
    alignment: 'US business-day calendar; no second leg',
    history: { business_days: 1, bars: null, text: 'one US business day, within the 4-business-day age bound' }
  },
  us_2y_d5_bps: {
    sampling: 'daily_business_day',
    series: 'FRED DGS2',
    observations: 6,
    spacing: 'five business days',
    formula: '(DGS2[t] - DGS2[t-5]) * 100, basis points',
    alignment: DAILY,
    history: { business_days: 6, bars: null, text: 'six US business-day prints spanning five business days' }
  },
  us_10y_real_yield: {
    sampling: 'daily_business_day',
    series: 'FRED DFII10 (H.15), one print per US business day',
    observations: 1,
    spacing: 'none; the transform reads one print',
    formula: 'real yield as published, percent',
    alignment: 'US business-day calendar; no second leg',
    history: { business_days: 1, bars: null, text: 'one US business day, within the 4-business-day age bound' }
  },
  us_10y_real_d5_bps: {
    sampling: 'daily_business_day',
    series: 'FRED DFII10',
    observations: 6,
    spacing: 'five business days',
    formula: '(DFII10[t] - DFII10[t-5]) * 100, basis points',
    alignment: DAILY,
    history: { business_days: 6, bars: null, text: 'six US business-day prints spanning five business days' }
  },
  broad_dollar_d1_pct: {
    sampling: 'daily_business_day',
    series: 'FRED DTWEXBGS (H.10), published weekly for the previous week',
    observations: 2,
    spacing: 'one business day',
    formula: '(DTWEXBGS[t] / DTWEXBGS[t-1] - 1) * 100, percent',
    alignment:
      'US business-day calendar read through the weekly H.10 publication clock: the newest print is already stale by the observed 2-business-day minimum, and the row is bounded by that clock rather than by its history',
    history: { business_days: 2, bars: null, text: 'two consecutive business-day prints' }
  },
  broad_dollar_d5_pct: {
    sampling: 'daily_business_day',
    series: 'FRED DTWEXBGS (H.10)',
    observations: 6,
    spacing: 'five business days',
    formula: '(DTWEXBGS[t] / DTWEXBGS[t-5] - 1) * 100, percent',
    alignment: DAILY,
    history: { business_days: 6, bars: null, text: 'six business-day prints spanning five business days' }
  },
  de_2y_yield: {
    sampling: 'daily_business_day',
    series: 'Bundesbank BBSIS 2Y spot, one print per German business day',
    observations: 1,
    spacing: 'none; the transform reads one print',
    formula: 'yield as published, percent',
    alignment:
      'German business-day calendar; the series carries a print forward across German holidays, so on a shared date the German leg may be older than the US leg it is subtracted from',
    history: { business_days: 1, bars: null, text: 'one German business day, within the 5-business-day age bound' }
  },
  us_de_2y_spread_d5_bps: {
    sampling: 'daily_business_day',
    series: 'FRED DGS2 joined to Bundesbank BBSIS 2Y',
    observations: 6,
    spacing: 'five aligned business days between the first and last aligned observation',
    formula:
      '((DGS2[t] - BBSIS[t]) - (DGS2[t-5a] - BBSIS[t-5a])) * 100, basis points, where t-5a is the fifth preceding date on which BOTH series printed',
    alignment:
      'inner join of the US and German business-day calendars: an observation exists only on a date both series print. A German print carried forward across a German holiday is a carry, not a print, and is excluded from the join rather than voting twice',
    history: {
      business_days: 6,
      bars: null,
      text: 'six aligned dates spanning at least five US and five German business days; the older leg sets the age, and the row expires when either leg does'
    }
  },
  gold_price: {
    sampling: 'hourly_bar',
    series: 'cached OANDA XAU/USD H1 close',
    observations: 1,
    spacing: 'none; the transform reads one bar',
    formula: 'close of the bar that closes into the boundary, USD per ounce',
    alignment:
      'OANDA 24/5 calendar; the market is shut from about 21:00Z Friday to 22:00Z Sunday, so a Friday session has no Saturday 05:00 print at all',
    history: { business_days: null, bars: 1, text: 'one boundary bar, within the 1-business-day age bound' }
  },
  gold_d1_pct: {
    sampling: 'session_close',
    series: 'cached OANDA XAU/USD H1 tape, reduced to one close per session',
    observations: 2,
    spacing: 'one trading session; the shift steps whole sessions and never 24 bars',
    formula: `(C[t] / C[t-1] - 1) * 100, percent, where C is the session close (${SESSION_CLOSE})`,
    alignment:
      'OANDA 24/5 sessions; a Monday reading steps back to Friday, so the change contains the weekend rather than pretending it away',
    history: { business_days: null, bars: 2, text: 'the boundary bars of two consecutive sessions: two bars, not two hours' }
  },
  gold_d5_pct: {
    sampling: 'session_close',
    series: 'cached OANDA XAU/USD H1 tape, reduced to one close per session',
    observations: 6,
    spacing: 'five trading sessions',
    formula: '(C[t] / C[t-5] - 1) * 100, percent',
    alignment: 'OANDA 24/5 sessions; five sessions back spans a weekend, and the span is stated rather than interpolated',
    history: { business_days: null, bars: 6, text: 'the boundary bars of six consecutive sessions' }
  },
  nasdaq100_price: {
    sampling: 'hourly_bar',
    series: 'cached OANDA NAS100/USD H1 close',
    observations: 1,
    spacing: 'none; the transform reads one bar',
    formula: 'close of the bar that closes into the boundary, index points',
    alignment:
      'OANDA 24/5 calendar; NAS100 closes early on US holidays, so a session can carry as few as 14 bars and a bar count is never read as a session count',
    history: { business_days: null, bars: 1, text: 'one boundary bar, within the 1-business-day age bound' }
  },
  nasdaq100_d5_pct: {
    sampling: 'session_close',
    series: 'cached OANDA NAS100/USD H1 tape, reduced to one close per session',
    observations: 6,
    spacing: 'five trading sessions',
    formula: '(C[t] / C[t-5] - 1) * 100, percent',
    alignment: 'OANDA 24/5 sessions; the same session-close rule as the gold rows, and an early close still yields one close for the session',
    history: { business_days: null, bars: 6, text: 'the boundary bars of six consecutive sessions' }
  },
  usdjpy_d1_pct: {
    sampling: 'daily_business_day',
    series: 'FRED DEXJPUS, one print per US business day',
    observations: 2,
    spacing: 'one business day',
    formula: '(DEXJPUS[t] / DEXJPUS[t-1] - 1) * 100, percent',
    alignment: 'US business-day calendar; no second leg',
    history: { business_days: 2, bars: null, text: 'two consecutive business-day prints' }
  },
  usdchf_d1_pct: {
    sampling: 'daily_business_day',
    series: 'FRED DEXSZUS, one print per US business day',
    observations: 2,
    spacing: 'one business day',
    formula: '(DEXSZUS[t] / DEXSZUS[t-1] - 1) * 100, percent',
    alignment: 'US business-day calendar; no second leg',
    history: { business_days: 2, bars: null, text: 'two consecutive business-day prints' }
  },
  fx_eurusd_momentum_1s_pct: {
    sampling: 'session_close',
    series: 'cached EUR/USD H1 tape, reduced to one close per session',
    observations: 2,
    spacing: 'one trading session',
    formula: '(C[t] / C[t-1] - 1) * 100, percent',
    alignment:
      'OANDA 24/5 sessions; the tape opens 22:00Z Sunday, so the Monday session close exists and the weekend gap sits inside the change rather than being filled',
    history: { business_days: null, bars: 2, text: 'the boundary bars of two consecutive sessions' }
  },
  fx_eurusd_momentum_5s_pct: {
    sampling: 'session_close',
    series: 'cached EUR/USD H1 tape, reduced to one close per session',
    observations: 6,
    spacing: 'five trading sessions',
    formula: '(C[t] / C[t-5] - 1) * 100, percent',
    alignment: 'OANDA 24/5 sessions; five sessions back spans a weekend',
    history: { business_days: null, bars: 6, text: 'the boundary bars of six consecutive sessions' }
  },
  fx_overnight_range_position: {
    sampling: 'hourly_bar',
    series: 'cached EUR/USD H1 tape',
    observations: 24,
    spacing: 'one hour between consecutive bars, over the session window defined below',
    formula:
      '(C[t] - min(low)) / (max(high) - min(low)) over the bars whose timestamps fall inside the session, where C[t] is the close of the bar closing into the boundary',
    alignment:
      'window = every H1 bar timestamped in [start boundary, end boundary), i.e. the session\'s own hours; the count is the bars the session actually printed (14 to 24), not an assumed 24, and a window with a non-positive span is undefined rather than neutral',
    history: {
      business_days: null,
      bars: 24,
      text: 'up to 24 bars of one session; the row is undefined when the session printed too few bars to span a range'
    }
  },
  fx_overnight_range_pips: {
    sampling: 'hourly_bar',
    series: 'cached EUR/USD H1 tape',
    observations: 24,
    spacing: 'one hour between consecutive bars, over the same window as the position row',
    formula: '(max(high) - min(low)) / 0.0001, expressed in pips and rounded to 0.1 pip',
    alignment:
      'EUR/USD pip = 0.0001 by the instrument\'s own quoting convention, so the pip figure is the price span divided by the pip size and is never the raw price difference; the ten-pip data-sufficiency floor (TH-5) is applied to the converted figure',
    history: { business_days: null, bars: 24, text: 'up to 24 bars of one session, the same window as the position row' }
  },
  fx_eurusd_volatility_120h_pct: {
    sampling: 'hourly_bar',
    series: 'cached EUR/USD H1 tape',
    observations: 121,
    spacing: 'one hour between consecutive bars, consecutive as printed',
    formula:
      'sigma = sqrt(sum((r - mean(r))^2) / (N - 1)) * 100, with r_i = ln(C_i / C_{i-1}) and N = 120 returns, unannualised; annualising would multiply by sqrt(24 * 252) and is explicitly not applied',
    alignment:
      'the 121 bars are consecutive as printed, so the window spans sessions and consumes the weekend gap as consecutive bars rather than imputing a price into it; the window states its first and last bar',
    history: { business_days: null, bars: 121, text: '121 consecutive printed bars, which the tapes show is six or more sessions' }
  },
  fx_eurusd_volatility_ratio_60s: {
    sampling: 'hourly_bar',
    series: 'cached EUR/USD H1 tape',
    observations: 121,
    spacing: 'one hour between consecutive bars, consecutive as printed',
    formula:
      'sigma_60 / sigma_120, each term the sample standard deviation of hourly log returns defined exactly as the 120h row defines it over its own window; undefined when sigma_120 is zero',
    alignment:
      'both windows are stated rather than implied: the 60-return window is the most recent 61 bars and the 120-return window the most recent 121, so the short window is nested inside the long one and the ratio consumes 121 bars in total',
    history: { business_days: null, bars: 121, text: '121 consecutive printed bars, the longer of the two nested windows' }
  }
};

// Every place the corrected operand differs from the proposal's stated depth, with the reason. The builder prints
// these beside the table; nothing here may be corrected silently.
const CORRECTIONS = [
  {
    key: 'gold_d1_pct',
    proposal_operand_depth: { kind: 'observations', count: 2 },
    corrected: '2 session closes: the boundary bars of two consecutive sessions',
    reason:
      'the proposal writes a "one-observation percentage change" against a cached H1 tape; one observation there is one hour, so the stated depth measures a one-hour change while the row is named and voted as a daily one'
  },
  {
    key: 'gold_d5_pct',
    proposal_operand_depth: { kind: 'observations', count: 6 },
    corrected: '6 session closes: the boundary bars of six consecutive sessions',
    reason:
      'six observations of an H1 tape are six hours, not five days; the depth is only right once the observation is defined as a session close'
  },
  {
    key: 'nasdaq100_d5_pct',
    proposal_operand_depth: { kind: 'observations', count: 6 },
    corrected: '6 session closes: the boundary bars of six consecutive sessions',
    reason: 'as gold_d5_pct: six hours on the H1 tape, not five sessions'
  },
  {
    key: 'fx_overnight_range_pips',
    proposal_operand_depth: { kind: 'sessions', count: 1 },
    corrected: 'up to 24 bars of one session, converted to pips at 0.0001',
    reason:
      'the transform "high minus low" yields a price difference, not pips; the row is denominated in pips and the TH-5 ten-pip floor is applied to pips, so the pip size has to be named and the conversion performed'
  },
  {
    key: 'fx_eurusd_volatility_120h_pct',
    proposal_operand_depth: { kind: 'observations', count: 120 },
    corrected: '121 bars, being 120 hourly log returns',
    reason:
      '120 returns are differenced from 121 closes; a window built from 120 bars yields 119 returns and silently measures something else'
  },
  {
    key: 'fx_eurusd_volatility_ratio_60s',
    proposal_operand_depth: { kind: 'observations', count: 60 },
    corrected: '121 bars, being a 60-return short window nested in a 120-return long window',
    reason:
      'the proposal leaves the longer window undefined and the count at 60, which cannot produce a ratio of two windows; both windows are now stated and the longer one sets the required history'
  },
  {
    key: 'us_de_2y_spread_d5_bps',
    proposal_operand_depth: { kind: 'observations', count: 6, legs: 2 },
    corrected: '6 aligned dates: the fifth preceding date on which both series printed',
    reason:
      'six observations of each series are not six observations of the spread: the legs print on different national calendars and the German series carries prints across German holidays, so the depth only means something once observations are aligned dates and carried prints are excluded'
  }
];

module.exports = { SPECIFICATIONS, CORRECTIONS, SESSION_CLOSE };
