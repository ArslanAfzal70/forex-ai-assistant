const { runBacktest } = require('../modules/backtesting');
const { parseCliArgs } = require('../modules/backtesting/utils');
const { asAppError } = require('../utils/errors');

const main = async () => {
  const config = parseCliArgs(process.argv.slice(2));
  const result = await runBacktest(config);
  console.log(JSON.stringify({
    success: true,
    runId: result.runId,
    summary: result.summary,
    paths: result.paths,
  }, null, 2));
};

main().catch((error) => {
  const normalized = asAppError(error);
  console.error(JSON.stringify({
    success: false,
    error_code: normalized.code,
    message: normalized.message,
    metadata: normalized.metadata,
  }, null, 2));
  process.exit(1);
});
