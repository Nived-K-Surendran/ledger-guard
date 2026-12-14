import crypto from 'node:crypto';
import pkg from 'express';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

export const getServerPublicKey = (): string => publicKey;

export const signPayload = (payload: string): string => {
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(payload);
  signer.end();
  return signer.sign(privateKey, 'base64');
};

export const verifyRsaSignature = (
  req: pkg.Request,
  res: pkg.Response,
  next: pkg.NextFunction,
): void => {
  const signature = req.header('x-signature');
  const timestamp = req.header('x-timestamp');

  if (!signature || !timestamp) {
    res.locals.signatureVerified = false;
    next();
    return;
  }

  const ageMs = Math.abs(Date.now() - Number(timestamp));
  if (Number.isNaN(ageMs) || ageMs > 5 * 60 * 1000) {
    res.status(401).json({ error: 'Replay attack blocked: expired or invalid x-timestamp' });
    return;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${timestamp}.${JSON.stringify(req.body)}`);
  verifier.end();

  const isValid = verifier.verify(publicKey, signature, 'base64');
  if (!isValid) {
    res.status(401).json({ error: 'Invalid RSA-256 payload signature' });
    return;
  }

  res.locals.signatureVerified = true;
  next();
};