import crypto from 'crypto';
import { logger } from '../utils/logger.js';

export interface KeyPairResult {
  publicKey: string;
  privateKey: string;
  thumbprint: string;
}

export class CryptoService {
  /**
   * Generates an enterprise-grade RSA-2048/4096 key pair in PEM format
   */
  static generateRSAKeyPair(modulusLength: number = 2048): KeyPairResult {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    });

    const thumbprint = this.calculateThumbprint(publicKey);
    return { publicKey, privateKey, thumbprint };
  }

  /**
   * Deterministically canonicalizes a JSON payload (sorted keys, no spaces)
   */
  static canonicalize(data: unknown): string {
    if (data === null || typeof data !== 'object') {
      return JSON.stringify(data);
    }

    if (Array.isArray(data)) {
      return '[' + data.map((item) => this.canonicalize(item)).join(',') + ']';
    }

    const record = data as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const parts = sortedKeys.map((key) => {
      const val = record[key];
      return `${JSON.stringify(key)}:${this.canonicalize(val)}`;
    });

    return '{' + parts.join(',') + '}';
  }

  /**
   * Signs a payload using an RSA Private Key with SHA-256
   */
  static signPayload(canonicalData: string, privateKeyPem: string): string {
    try {
      const signer = crypto.createSign('SHA256');
      signer.update(canonicalData, 'utf8');
      signer.end();
      return signer.sign(privateKeyPem, 'base64');
    } catch (error) {
      logger.error('Cryptographic signing failed:', { error });
      throw new Error('Cryptographic signature creation failed.');
    }
  }

  /**
   * Verifies an RSA-256 signature against an RSA Public Key
   */
  static verifySignature(canonicalData: string, signatureBase64: string, publicKeyPem: string): boolean {
    try {
      const verifier = crypto.createVerify('SHA256');
      verifier.update(canonicalData, 'utf8');
      verifier.end();
      return verifier.verify(publicKeyPem, signatureBase64, 'base64');
    } catch (error) {
      logger.warn('Signature verification exception:', { error });
      return false;
    }
  }

  /**
   * Computes a SHA-256 thumbprint of a public key for identification and audit logging
   */
  static calculateThumbprint(publicKeyPem: string): string {
    const cleaned = publicKeyPem
      .replace(/-----BEGIN PUBLIC KEY-----/g, '')
      .replace(/-----END PUBLIC KEY-----/g, '')
      .replace(/\s+/g, '');
    return crypto.createHash('sha256').update(cleaned).digest('hex').substring(0, 16);
  }
}
