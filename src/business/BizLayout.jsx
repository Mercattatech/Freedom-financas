import React, { useEffect, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { useTheme } from 'next-themes';
import {
  LayoutDashboard, ArrowDownToLine, ArrowUpFromLine, Users, Truck, Package, FileSignature, Repeat, BarChart3, Clock3,
  Settings, ChevronsUpDown, Menu, X, Moon, Sun, Home, Plus, PiggyBank, Sparkles,
  Car, CalendarCheck, CalendarRange, KeyRound, ClipboardCheck, Wrench, ShieldAlert, FileWarning, CircleDot,
  TrendingUp, Receipt, Gauge, LogOut, SlidersHorizontal, ChevronDown, ChevronRight,
} from 'lucide-react';
import { useBiz, useBizQuery } from './BizContext';
import { cx } from './components/ui';
import CfoChatPanel from './components/CfoChatPanel';

const NAV = [
  [null, [['', 'Visão geral', LayoutDashboard, 'relatorios:read']]],
  ['Financeiro', [['receber', 'Contas a receber', ArrowDownToLine], ['pagar', 'Contas a pagar', ArrowUpFromLine], ['reservas', 'Meta de caixa', PiggyBank, 'relatorios:read']]],
  ['Comercial', [['propostas', 'Propostas', FileSignature], ['contratos', 'Contratos', Repeat], ['clientes', 'Clientes', Users]]],
  ['Operação', [['produtos', 'Produtos e estoque', Package], ['fornecedores', 'Fornecedores', Truck], ['equipe', 'Equipe e horas', Clock3]]],
  ['Análises', [['relatorios', 'DRE e margens', BarChart3, 'relatorios:read'], ['consultor-ia', 'Consultor CFO IA', Sparkles, 'relatorios:read']]],
];

const RENT_GROUPS = [
  {
    key: 'op',
    label: 'Operação',
    items: [
      ['locadora', 'Dashboard', Gauge, 'rent:read'],
      ['locadora/disponibilidade', 'Disponibilidade', CalendarRange, 'rent:read'],
      ['locadora/reservas', 'Reservas', CalendarCheck, 'rent:read'],
      ['locadora/locacoes', 'Locações (Funil)', KeyRound, 'rent:read'],
      ['locadora/contratos', 'Contratos', FileSignature, 'rent:read'],
      ['locadora/entregas', 'Entregas e devoluções', Repeat, 'rent:read'],
      ['locadora/clientes', 'Clientes e condutores', Users, 'rent:read'],
      ['locadora/vistorias', 'Vistorias', ClipboardCheck, 'rent:read'],
    ],
  },
  {
    key: 'frota',
    label: 'Frota e manutenção',
    items: [
      ['locadora/frota', 'Frota', Car, 'rent:read'],
      ['locadora/oficina', 'Oficina', Wrench, 'rent:read'],
      ['locadora/manutencoes', 'Manutenções', Settings, 'rent:read'],
      ['locadora/pneus', 'Pneus', CircleDot, 'rent:read'],
    ],
  },
  {
    key: 'riscos',
    label: 'Documentação e riscos',
    items: [
      ['locadora/documentacao', 'Documentação', FileWarning, 'rent:read'],
      ['locadora/multas', 'Multas', ShieldAlert, 'rent:read'],
      ['locadora/sinistros', 'Sinistros', ShieldAlert, 'rent:read'],
    ],
  },
  {
    key: 'fin',
    label: 'Financeiro e ativos',
    items: [
      ['locadora/financeiro', 'Financeiro da frota', Receipt, 'rent:read'],
      ['locadora/rentabilidade', 'Rentabilidade', TrendingUp, 'rent:read'],
      ['locadora/desmobilizacao', 'Desmobilização', LogOut, 'rent:read'],
    ],
  },
  {
    key: 'rel',
    label: 'Relatórios',
    items: [
      ['locadora/relatorios', 'Relatórios e IA', BarChart3, 'rent:read'],
    ],
  },
  {
    key: 'cfg',
    label: 'Configurações',
    items: [
      ['locadora/configuracoes', 'Configurações', SlidersHorizontal, 'rent:read'],
    ],
  },
];

function CompanySwitcher() {
  const { companies, company, setCompanyId } = useBiz();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-[var(--side-active)] text-left" aria-expanded={open}>
        <span className="w-9 h-9 rounded-lg grid place-items-center text-white font-extrabold text-sm shrink-0 overflow-hidden" style={{ background: company?.cor_secundaria || '#5161D6' }}>
          {company?.logo_url ? <img src={company.logo_url} alt="" className="w-full h-full object-cover" /> : (company?.nome_fantasia || company?.razao_social || '?')[0]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold text-white truncate">{company?.nome_fantasia || company?.razao_social}</span>
          <span className="block text-xs text-[var(--side-ink)] truncate">
            {({
              OWNER: 'Proprietário', ADMIN: 'Administrador', GERENTE_FILIAL: 'Gerente de Filial',
              GESTOR_FROTA: 'Gestor de Frota', ATENDENTE: 'Atendente', FINANCEIRO: 'Financeiro',
              COMERCIAL: 'Comercial', OFICINA: 'Oficina', MULTAS: 'Multas', VISTORIADOR: 'Vistoriador',
              OPERACIONAL: 'Operacional', CLIENTE_CORPORATIVO: 'Cliente Corporativo', AUDITOR: 'Auditor',
              LEITURA: 'Somente leitura', COLABORADOR: 'Colaborador',
            })[company?.papel] || company?.papel}
          </span>
        </span>
        <ChevronsUpDown className="w-4 h-4 text-[var(--side-ink)]" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] shadow-xl z-50 py-1 max-h-72 overflow-y-auto">
          {companies.map((c) => (
            <button key={c.id} onClick={() => { setCompanyId(c.id); setOpen(false); }} className={cx('w-full text-left px-3 py-2 text-sm hover:bg-[var(--paper)] flex items-center justify-between gap-2', c.id === company?.id && 'font-bold')}>
              <span className="truncate">{c.nome_fantasia || c.razao_social}</span>
              {(c.modulos_ativos || []).includes('LOCADORA_VEICULOS') && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--result-soft)] text-[var(--result)] shrink-0">RENT</span>
              )}
            </button>
          ))}
          {company?.papel !== 'COLABORADOR' && (
            <Link to="/empresas/nova" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-[var(--result)] font-semibold hover:bg-[var(--paper)] border-t border-[var(--line)]">
              <Plus className="w-4 h-4" />Nova empresa
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function SideNav({ onNavigate }) {
  const { can, papel, hasModule } = useBiz();
  const loc = useLocation();
  const rentActive = hasModule('LOCADORA_VEICULOS');
  const findGroupForPath = (path) => {
    const clean = path.replace(/^\/empresas\/?/, '');
    for (const grp of RENT_GROUPS) {
      if (grp.items.some(([to]) => (to === 'locadora' ? clean === 'locadora' : clean.startsWith(to)))) return grp.key;
    }
    return 'op';
  };
  const [openGroup, setOpenGroup] = useState(() => findGroupForPath(loc.pathname));
  useEffect(() => {
    if (loc.pathname.startsWith('/empresas/locadora')) {
      setOpenGroup(findGroupForPath(loc.pathname));
    }
  }, [loc.pathname]);
  const nav = papel === 'COLABORADOR' ? NAV.filter(([g]) => g === 'Financeiro') : NAV;

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Módulo Empresas">
      {rentActive && papel !== 'COLABORADOR' && (
        <div className="mb-3 pb-3 border-b border-white/10">
          <div className="px-2.5 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">Freedom Rent</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">Ativo</span>
          </div>
          {RENT_GROUPS.map((grp) => {
            const visible = grp.items.filter(([, , , perm]) => !perm || can(perm));
            if (!visible.length) return null;
            const hasActiveRoute = visible.some(([to]) => (to === 'locadora' ? loc.pathname === '/empresas/locadora' : loc.pathname.startsWith(`/empresas/${to}`)));
            const isOpen = openGroup === grp.key || hasActiveRoute;
            return (
              <div key={grp.key} className="mb-1.5">
                <button
                  type="button"
                  onClick={() => setOpenGroup((p) => (p === grp.key ? null : grp.key))}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-xs font-semibold text-[#7D879B] hover:text-white"
                >
                  <span>{grp.label}</span>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
                {isOpen && visible.map(([to, label, Icon]) => (
                  <NavLink
                    key={to}
                    to={`/empresas/${to}`}
                    end={to === 'locadora'}
                    onClick={onNavigate}
                    className={({ isActive }) => cx(
                      'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] font-medium transition',
                      isActive ? 'bg-[var(--side-active)] text-white' : 'text-[var(--side-ink)] hover:text-white hover:bg-[var(--side-active)]/60',
                    )}
                  >
                    <Icon className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} />
                    <span className="truncate">{label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {nav.map(([group, items]) => {
        const visible = items.filter(([, , , perm]) => !perm || can(perm));
        if (!visible.length) return null;
        return (
          <div key={group || 'top'} className="mb-4">
            {group && <p className="px-2.5 mb-1 text-xs font-semibold text-[#7D879B]">{group}</p>}
            {visible.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={`/empresas${to ? `/${to}` : ''}`}
                end={!to}
                onClick={onNavigate}
                className={({ isActive }) => cx(
                  'flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium transition',
                  isActive ? 'bg-[var(--side-active)] text-white' : 'text-[var(--side-ink)] hover:text-white hover:bg-[var(--side-active)]/60',
                )}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.8} />{label}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

function FloatingCfoDrawer() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { can } = useBiz();
  const summaryQ = useBizQuery('/ai/cfo/summary', {}, { enabled: open && can('relatorios:read') });
  const isCfoPage = loc.pathname.startsWith('/empresas/consultor-ia');
  if (!can('relatorios:read') || isCfoPage) return null;

  return (
    <div className="biz-noprint">
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 h-11 px-4 rounded-full bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white text-sm font-bold shadow-lg hover:brightness-110 transition"
          aria-label="Abrir Consultor CFO IA"
        >
          <Sparkles className="w-4 h-4" />
          CFO IA
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="flex-1 bg-black/40" onClick={() => setOpen(false)} />
          <div className="w-full max-w-[460px] h-full bg-[var(--surface)] border-l border-[var(--line)] shadow-2xl flex flex-col">
            <CfoChatPanel
              variant="drawer"
              openaiConfigurado={summaryQ.data ? (summaryQ.data.ai_configurado ?? summaryQ.data.openai_configurado) : true}
              aiStatus={summaryQ.data?.ai_status || null}
              onOpenFull={() => setOpen(false)}
              onClose={() => setOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function BizLayout({ children }) {
  const [mobile, setMobile] = useState(false);
  const { theme, setTheme } = useTheme();
  const { can } = useBiz();
  const loc = useLocation();
  const sidebar = (
    <div className="flex flex-col h-full bg-[var(--side)]">
      <div className="px-3 pt-4 pb-3 border-b border-white/5"><CompanySwitcher /></div>
      <SideNav onNavigate={() => setMobile(false)} />
      <div className="px-3 py-3 border-t border-white/5 space-y-0.5">
        {can('config:write') && (
          <NavLink to="/empresas/configuracoes" onClick={() => setMobile(false)} className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium', isActive ? 'bg-[var(--side-active)] text-white' : 'text-[var(--side-ink)] hover:text-white')}>
            <Settings className="w-[18px] h-[18px]" strokeWidth={1.8} />Configurações
          </NavLink>
        )}
        <Link to="/Dashboard" className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium text-[var(--side-ink)] hover:text-white"><Home className="w-[18px] h-[18px]" strokeWidth={1.8} />Finanças pessoais</Link>
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium text-[var(--side-ink)] hover:text-white">
          {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        </button>
      </div>
    </div>
  );
  return (
    <div className="biz min-h-screen lg:pl-[256px]">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[256px] z-40 biz-noprint">{sidebar}</aside>
      <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between h-14 px-4 bg-[var(--side)] text-white biz-noprint">
        <span className="font-bold">Freedom Empresas</span>
        <button onClick={() => setMobile(true)} aria-label="Abrir menu" className="p-2"><Menu className="w-5 h-5" /></button>
      </div>
      {mobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[280px] h-full">{sidebar}</div>
          <button className="flex-1 bg-black/50" onClick={() => setMobile(false)} aria-label="Fechar menu"><X className="w-6 h-6 text-white ml-auto mr-4" /></button>
        </div>
      )}
      <main key={loc.pathname} className="px-4 sm:px-6 lg:px-10 py-6 lg:py-8 max-w-[1440px]">{children}</main>
      <FloatingCfoDrawer />
      <Toaster richColors position="top-right" />
    </div>
  );
}
