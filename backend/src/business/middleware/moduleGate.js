const { assertModuleActive } = require('../services/modules');

// Middleware de isolamento modular: bloqueia rotas e APIs quando o módulo está desativado na empresa
const requireModule = (moduleCode) => async (req, res, next) => {
  try {
    if (!req.ctx?.companyId) return next();
    await assertModuleActive(req.ctx.companyId, moduleCode);
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = { requireModule };
