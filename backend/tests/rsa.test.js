import { describe, it, expect } from '@jest/globals';
import { CryptoService } from '../src/services/cryptoService.js';

describe('RSA-256 Asymmetric Cryptography & Zero-Knowledge Verification Suite', () => {
  it('generates valid RSA-2048 key pairs with valid thumbprints', () => {
    const keys = CryptoService.generateRSAKeyPair(2048);

    expect(keys.publicKey).toContain('BEGIN PUBLIC KEY');
    expect(keys.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(keys.thumbprint).toMatch(/^[a-f0-9]{16}$/);
  });

  it('guarantees deterministic JSON canonicalization regardless of key ordering', () => {
    const obj1 = { z: 1, a: 2, m: { nestedB: 'hello', nestedA: 123 } };
    const obj2 = { a: 2, m: { nestedA: 123, nestedB: 'hello' }, z: 1 };

    const canonical1 = CryptoService.canonicalize(obj1);
    const canonical2 = CryptoService.canonicalize(obj2);

    expect(canonical1).toBe(canonical2);
    expect(canonical1).toBe('{"a":2,"m":{"nestedA":123,"nestedB":"hello"},"z":1}');
  });

  it('signs and verifies a valid billing payload using RSA-256', () => {
    const keys = CryptoService.generateRSAKeyPair(2048);
    const payload = {
      tenantId: 'company-a',
      serviceCategory: 'compute',
      amount: 129.5,
      timestamp: 1731550000000,
    };

    const canonical = CryptoService.canonicalize(payload);
    const signature = CryptoService.signPayload(canonical, keys.privateKey);

    expect(signature).toBeDefined();
    expect(signature.length).toBeGreaterThan(50);

    const isValid = CryptoService.verifySignature(canonical, signature, keys.publicKey);
    expect(isValid).toBe(true);
  });

  it('strictly rejects tampered payloads with altered financial parameters', () => {
    const keys = CryptoService.generateRSAKeyPair(2048);
    const originalPayload = {
      tenantId: 'company-a',
      amount: 100.0,
      idempotencyKey: 'tx_original_123',
    };

    const canonicalOriginal = CryptoService.canonicalize(originalPayload);
    const signature = CryptoService.signPayload(canonicalOriginal, keys.privateKey);

    // Attacker tampers with amount (e.g. changing $100 to $1.00)
    const tamperedPayload = {
      tenantId: 'company-a',
      amount: 1.0,
      idempotencyKey: 'tx_original_123',
    };
    const canonicalTampered = CryptoService.canonicalize(tamperedPayload);

    const isTamperedValid = CryptoService.verifySignature(canonicalTampered, signature, keys.publicKey);
    expect(isTamperedValid).toBe(false);
  });
});
