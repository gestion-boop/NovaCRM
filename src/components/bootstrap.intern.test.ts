// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/settings/bootstrap';

const f = vi.hoisted(() => ({ from: vi.fn(), get: vi.fn() }));
vi.mock('../../api/_supabaseAdmin.js', () => ({
  supabaseAdmin: { from: f.from },
  getAuthedUser: f.get,
  statusForError: () => 401,
  isSuperAdminUser: vi.fn(),
}));

const allowed = { starts_at: '2021-01-01', allowed_modules: ['messages'] };
function seed({ access = allowed, expiry = '2099-01-01', active = true } = {}) {
  const rows: Record<string, unknown[]> = {
    profiles: [{ is_active: active, is_validated: true }, [
      { id: 'peer', full_name: 'Collègue' }, { id: 'guest', full_name: 'Client' },
      { id: 'old', full_name: 'Ancien membre' },
    ]],
    user_roles: [{ expires_at: expiry }, [
      { user_id: 'peer', role: 'commercial' }, { user_id: 'guest', role: 'client_guest' },
      { user_id: 'old', role: 'intern', expires_at: '2020-01-01' },
    ]],
    intern_details: [access],
    agency_members: [[{ agency_id: 'visio' }], [
      { user_id: 'peer', agency_id: 'autre' }, { user_id: 'guest', agency_id: 'autre' },
      { user_id: 'old', agency_id: 'visio' },
    ]],
  };
  f.from.mockImplementation((table: string) => {
    const data = rows[table].shift();
    const q: any = { select: () => q, eq: () => q, limit: () => q, maybeSingle: () => q,
      then: (resolve: any) => resolve({ data, error: null }) };
    return q;
  });
}
async function request() {
  const res: any = { setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  await handler({ method: 'GET', url: '/api/settings/bootstrap?intern_message_directory=1' }, res);
  return res;
}
beforeEach(() => { vi.clearAllMocks(); f.get.mockResolvedValue({ id: 'intern' }); });

describe('Annuaire restreint de la messagerie stagiaire', () => {
  it('renvoie le nom et les agences, sans invités ni accès expirés', async () => {
    seed();
    const res = await request();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ contacts: [{ id: 'peer', name: 'Collègue', agencies: ['autre'] }] });
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });
  it.each([{ access: { ...allowed, allowed_modules: [] } }, { expiry: '2020-01-01' }, { active: false }])(
    'refuse une session hors périmètre : %o', async (config) => {
      seed(config);
      const res = await request();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(f.from).toHaveBeenCalledTimes(4);
    },
  );
});
