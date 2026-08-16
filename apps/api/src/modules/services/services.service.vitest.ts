import { describe, expect, it } from 'vitest';
import { describeServiceDeleteBlockers } from './services.service.js';

const NONE = {
  appointments: 0,
  appointmentServices: 0,
  packageTemplates: 0,
  customerPackages: 0,
};

describe('service delete blockers', () => {
  it('allows deletion when nothing references the service', () => {
    expect(describeServiceDeleteBlockers(NONE)).toBeNull();
  });

  it('blocks deletion for appointment history', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, appointments: 3 });
    expect(message).toContain('randevu geçmişi');
    expect(message).not.toContain('paket tanımı');
  });

  it('treats multi-service appointment rows as appointment history', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, appointmentServices: 1 });
    expect(message).toContain('randevu geçmişi');
  });

  it('blocks deletion for package definitions', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, packageTemplates: 2 });
    expect(message).toContain('paket tanımı');
    expect(message).not.toContain('randevu geçmişi');
  });

  it('blocks deletion for packages already sold to customers', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, customerPackages: 1 });
    expect(message).toContain('paket tanımı');
  });

  it('lists both reasons without repeating them', () => {
    const message = describeServiceDeleteBlockers({
      appointments: 4,
      appointmentServices: 2,
      packageTemplates: 1,
      customerPackages: 5,
    });
    expect(message).toContain('randevu geçmişi ve paket tanımı');
    expect(message?.match(/randevu geçmişi/g)).toHaveLength(1);
  });

  it('always points the user to deactivation as the alternative', () => {
    expect(describeServiceDeleteBlockers({ ...NONE, appointments: 1 })).toContain(
      'pasifleştirebilirsiniz',
    );
  });
});
