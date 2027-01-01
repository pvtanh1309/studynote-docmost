import { Feature } from '../../common/features';
import { LicenseCheckService } from './license-check.service';

describe('LicenseCheckService', () => {
  const service = new LicenseCheckService();

  it('offers no paid feature, whatever key is stored', () => {
    for (const feature of Object.values(Feature)) {
      expect(service.hasFeature('key', feature, 'enterprise')).toBe(false);
    }
    expect(service.resolveFeatures('key', 'enterprise')).toEqual([]);
    expect(service.resolvePublicFeatures('key', 'enterprise')).toEqual([]);
    expect(service.resolveTier('key', 'enterprise')).toBe('free');
  });

  it('never limits the number of members', async () => {
    expect(service.getHardSeatLimit('key')).toBeNull();
    await expect(service.refreshSeatUsage('key')).resolves.toBeUndefined();
  });
});
