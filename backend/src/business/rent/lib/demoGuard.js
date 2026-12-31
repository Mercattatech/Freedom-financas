// Proteção para garantir que mecanismos demonstrativos e seeds locais nunca rodem em produção
const { forbidden } = require('../../lib/errors');

function isDemoEnvironment() {
  if (process.env.FREEDOM_LOCAL_DEMO === 'true') return true;
  if (process.env.NODE_ENV === 'production') return false;
  const db = process.env.DATABASE_URL || '';
  return /127\.0\.0\.1|localhost/.test(db);
}

function assertDemoAllowed(featureLabel = 'Ação demonstrativa local') {
  if (!isDemoEnvironment()) {
    throw forbidden(`${featureLabel} bloqueada em ambiente de produção. Utilize as integrações homologadas.`);
  }
}

module.exports = { isDemoEnvironment, assertDemoAllowed };
