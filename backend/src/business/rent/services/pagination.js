// Utilitário de paginação, busca e ordenação server-side para listagens Freedom Rent
function parsePageParams(q = {}, { defaultLimit = 25, maxLimit = 100, defaultSort = null, allowedSorts = [] } = {}) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(q.limit, 10) || defaultLimit));
  const sort = allowedSorts.includes(q.sort) ? q.sort : defaultSort;
  const dir = String(q.dir || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const paginated = q.paginated === '1' || q.paginated === 'true' || q.page !== undefined;
  return { page, limit, skip: (page - 1) * limit, sort, dir, paginated };
}

function buildPaginationMeta(total, page, limit) {
  return {
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

function paginateArray(items = [], q = {}, opts = {}) {
  const { page, limit, skip, paginated } = parsePageParams(q, opts);
  const total = items.length;
  if (!paginated) return items;
  return {
    items: items.slice(skip, skip + limit),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

module.exports = { parsePageParams, buildPaginationMeta, paginateArray };
