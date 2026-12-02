import React, { useState, useEffect } from 'react';
import { apiClient } from '../services/api';
import { useTenant } from '../context/TenantContext';
import {
  KeyRound,
  Copy,
  Check,
  Download,
  RotateCw,
  Eye,
  EyeOff,
  Terminal,
  ShieldCheck,
  Hash,
} from 'lucide-react';

export const KeyManager: React.FC = () => {
  const { currentTenant, addToast } = useTenant();

  const [keys, setKeys] = useState<{
    apiKey: string;
    rsaPublicKey: string;
    rsaPrivateKey?: string;
    thumbprint: string;
    keyType: string;
    hashAlgorithm: string;
  } | null>(null);

  const [showPrivateKey, setShowPrivateKey] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isRotating, setIsRotating] = useState<boolean>(false);

  useEffect(() => {
    fetchKeys();
  }, [currentTenant?.tenantId]);

  const fetchKeys = async () => {
    try {
      const res = await apiClient.get('/api/keys');
      if (res.data?.success) {
        setKeys(res.data.keys);
      }
    } catch (err) {
      console.warn('Error fetching keys:', err);
    }
  };

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRotateKeys = async () => {
    if (!window.confirm('Are you sure you want to rotate the RSA-2048 key pair? Existing API signatures using previous keys will be invalidated.')) {
      return;
    }

    setIsRotating(true);
    try {
      const res = await apiClient.post('/api/keys/rotate');
      if (res.data?.success) {
        setKeys(res.data.keys);
        addToast('success', 'Keys Rotated', 'Fresh RSA-2048 key pair generated and registered.');
      }
    } catch {
      addToast('error', 'Rotation Failed', 'Failed to rotate keys.');
    } finally {
      setIsRotating(false);
    }
  };

  const curlSnippet = `curl -X POST http://localhost:5000/api/ledger/charge \\
  -H "Authorization: Bearer <JWT_OR_API_KEY>" \\
  -H "Content-Type: application/json" \\
  -H "X-Idempotency-Key: idemp_${Date.now()}" \\
  -H "X-Signed-Timestamp: ${Date.now()}" \\
  -H "X-Signature: <RSA256_BASE64_SIGNATURE>" \\
  -d '{"serviceCategory":"compute","amount":15.0,"unitsConsumed":10,"unitType":"compute_core_hours"}'`;

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-indigo-400" />
            <span>Developer API Keys & Cryptographic Credentials</span>
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Zero-Knowledge Asymmetric RSA-2048 Authentication Layer
          </p>
        </div>

        <button
          onClick={handleRotateKeys}
          disabled={isRotating}
          className="px-4 py-2 rounded-xl bg-slate-950 border border-slate-700 hover:border-indigo-500 text-slate-200 text-xs font-semibold font-mono flex items-center gap-2 transition disabled:opacity-50"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRotating ? 'animate-spin text-indigo-400' : ''}`} />
          <span>Rotate RSA Key Pair</span>
        </button>
      </div>

      {/* Primary Key Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* API Key */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-indigo-400" />
              <span>Tenant Live API Key</span>
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              ACTIVE
            </span>
          </div>

          <p className="text-xs text-slate-400 font-mono">
            Used for authenticating microservices to the API Gateway via the <code className="text-indigo-400">X-API-Key</code> header.
          </p>

          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between font-mono text-xs text-slate-200">
            <span className="truncate mr-2">{keys?.apiKey || 'lg_live_loading...'}</span>
            <button
              onClick={() => handleCopy(keys?.apiKey || '', 'apiKey')}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
              title="Copy API Key"
            >
              {copiedField === 'apiKey' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {/* Thumbprint */}
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs font-mono flex items-center justify-between">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-indigo-400" />
              Public Key Thumbprint
            </span>
            <span className="text-indigo-300 font-bold">{keys?.thumbprint || '—'}</span>
          </div>
        </div>

        {/* Cryptographic Spec Info */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Zero-Knowledge Security Specs</span>
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              RSA-2048 PKCS#8
            </span>
          </div>

          <ul className="space-y-2 text-xs font-mono text-slate-400">
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
              <span>Algorithm: <strong className="text-slate-200">RSASSA-PKCS1-v1_5 / SHA-256</strong></span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>Replay Window: <strong className="text-slate-200">300 seconds (5 mins max drift)</strong></span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
              <span>Nonce Cache: <strong className="text-slate-200">Redis TTL with atomic SET NX</strong></span>
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
              <span>Canonicalizer: <strong className="text-slate-200">Deterministic RFC 8785 JSON</strong></span>
            </li>
          </ul>
        </div>
      </div>

      {/* RSA Public & Private Keys */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* RSA Public Key (SPKI) */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200">RSA-2048 Public Key (SPKI)</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleCopy(keys?.rsaPublicKey || '', 'publicKey')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
                title="Copy Public Key"
              >
                {copiedField === 'publicKey' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
              <button
                onClick={() => handleDownload(keys?.rsaPublicKey || '', `public_key_${currentTenant?.tenantId}.pem`)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
                title="Download PEM"
              >
                <Download className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 h-44 overflow-y-auto select-all leading-tight">
            {keys?.rsaPublicKey || 'Loading public key...'}
          </div>
        </div>

        {/* RSA Private Key (PKCS#8) */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200">RSA-2048 Private Key (PKCS#8)</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowPrivateKey(!showPrivateKey)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
                title="Toggle visibility"
              >
                {showPrivateKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                onClick={() => handleCopy(keys?.rsaPrivateKey || '', 'privateKey')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
                title="Copy Private Key"
              >
                {copiedField === 'privateKey' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
              <button
                onClick={() => handleDownload(keys?.rsaPrivateKey || '', `private_key_${currentTenant?.tenantId}.pem`)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
                title="Download PEM"
              >
                <Download className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 h-44 overflow-y-auto select-all leading-tight">
            {showPrivateKey
              ? keys?.rsaPrivateKey || 'No private key available'
              : '••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••\n(Click eye icon to reveal key)'}
          </div>
        </div>
      </div>

      {/* Developer Integration Code Sample */}
      <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-400" />
            <span>Developer Integration: Cryptographic CLI Request</span>
          </h3>
          <button
            onClick={() => handleCopy(curlSnippet, 'curl')}
            className="text-xs text-indigo-400 hover:text-indigo-300 font-mono flex items-center gap-1"
          >
            {copiedField === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copy cURL</span>
          </button>
        </div>
        <pre className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
          {curlSnippet}
        </pre>
      </div>
    </div>
  );
};
