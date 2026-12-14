import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const MAX_DRIFT_MS = 5 * 60 * 1000;

export function getServerPublicKey(): string {
  return publicKey;
}

export function signBillingPayload(timestamp: number, body: unknown): string {
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${timestamp}.${JSON.stringify(body)}`);
  signer.end();
  return signer.sign(privateKey, 'base64');
}

export const verifyRsaSignature = (req: Request, res: Response, next: NextFunction): void => {
  const signature = req.header('x-signature');
  const rawTimestamp = req.header('x-timestamp');

  if (!signature || !rawTimestamp) {
    res.locals.signatureVerified = false;
    res.locals.signature = 'UNSIGNED_DEV_MODE';
    res.locals.signedTimestamp = Date.now();
    next();
    return;
  }

  const signedTimestamp = Number(rawTimestamp);
  if (Number.isNaN(signedTimestamp) || Math.abs(Date.now() - signedTimestamp) > MAX_DRIFT_MS) {
    res.status(401).json({
      status: 'error',
      message: 'Replay attack protection: x-timestamp missing or outside 5-minute window',
    });
    return;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${signedTimestamp}.${JSON.stringify(req.body)}`);
  verifier.end();

  const valid = verifier.verify(publicKey, signature, 'base64');
  if (!valid) {
    res.status(401).json({
      status: 'error',
      message: 'RSA-256 signature verification failed: payload tampered or invalid key',
    });
    return;
  }

  res.locals.signatureVerified = true;
  res.locals.signature = signature;
  res.locals.signedTimestamp = signedTimestamp;
  next();
};