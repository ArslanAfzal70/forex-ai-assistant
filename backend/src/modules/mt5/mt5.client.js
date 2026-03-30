const env = require('../../config/env');
const { AppError } = require('../../utils/errors');

class Mt5HttpClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async request(path, options = {}, timeoutMs = 15000) {
    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new AppError('MT5_SERVICE_UNREACHABLE', 'MT5 service is unreachable', 503, {
        path,
        cause: error.message,
      });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      throw new AppError('MT5_INVALID_RESPONSE', 'MT5 service returned invalid JSON', 503, {
        path,
        cause: error.message,
      });
    }

    if (!response.ok) {
      throw new AppError(payload.error_code || 'MT5_REQUEST_FAILED', payload.message || 'MT5 request failed', response.status, {
        path,
        status: response.status,
        payload,
      });
    }

    return payload;
  }

  health() {
    return this.request('/health');
  }

  getAccount() {
    return this.request('/account');
  }

  getSymbol(symbol) {
    return this.request(`/symbols/${encodeURIComponent(symbol)}`);
  }

  getCandles(symbol, timeframe, count) {
    return this.request(`/market/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&count=${count}`);
  }

  getCandlesRange(symbol, timeframe, fromIso, toIso) {
    return this.request(`/market/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`);
  }

  getPositions(symbol = null) {
    const suffix = symbol ? `?symbol=${encodeURIComponent(symbol)}` : '';
    return this.request(`/positions${suffix}`);
  }

  getOrderHistory(fromIso, toIso) {
    return this.request(`/history/orders?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`);
  }

  getDealHistory(fromIso, toIso) {
    return this.request(`/history/deals?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`);
  }

  placeMarketOrder(payload) {
    return this.request('/orders/market', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  closePosition(payload) {
    return this.request('/orders/close', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

module.exports = new Mt5HttpClient(env.pythonMt5ServiceUrl);
