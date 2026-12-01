'use strict';

// Source adapters are independent of an assignment's model coefficients and evaluation design.
// They are read-only and bounded; they do not approve a source, select a period or write data.

module.exports = {
  dxyGuard: require('./dxy_guard'),
  forexFactory: require('./forex_factory'),
  fred: require('./fred'),
  treasury: require('./treasury')
};
