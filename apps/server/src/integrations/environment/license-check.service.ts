import { Injectable } from '@nestjs/common';

// This edition has no paid features. Callers keep their checks, which refuse
// the settings that would switch on code this repository does not have.
@Injectable()
export class LicenseCheckService {
  hasFeature(_licenseKey: string, _feature: string, _plan?: string): boolean {
    return false;
  }

  getHardSeatLimit(_licenseKey: string): number | null {
    return null;
  }

  async refreshSeatUsage(_licenseKey: string): Promise<void> {}

  resolveFeatures(_licenseKey: string, _plan: string): string[] {
    return [];
  }

  resolvePublicFeatures(_licenseKey: string, _plan: string): string[] {
    return [];
  }

  resolveTier(_licenseKey: string, _plan: string): string {
    return 'free';
  }
}
