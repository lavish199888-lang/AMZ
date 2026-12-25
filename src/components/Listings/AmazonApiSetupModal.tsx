import React, { useState, useEffect } from 'react';

interface AmazonApiSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ServerStatusResponse {
  configured: boolean;
  marketplaceId: string;
  marketplaceName: string;
  region: string;
  endpoint: string;
  readOnly: boolean;
  supportedRoles: string[];
  prohibitedOperations: string[];
  status: string;
  missingFields: string[];
}

export const AmazonApiSetupModal: React.FC<AmazonApiSetupModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [serverStatus, setServerStatus] = useState<ServerStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; data?: any } | null>(null);
  const [isTesting, setIsTesting] = useState<boolean>(false);

  // Check backend SP-API status securely (no secrets exposed)
  useEffect(() => {
    if (!isOpen) return;
    let isCancelled = false;

    async function checkStatus() {
      try {
        setIsLoading(true);
        const res = await fetch('/api/amazon/status');
        if (res.ok) {
          const data = (await res.json()) as ServerStatusResponse;
          if (!isCancelled) {
            setServerStatus(data);
            setIsLoading(false);
          }
        } else {
          if (!isCancelled) {
            setServerStatus({
              configured: false,
              marketplaceId: 'A17E79C6D8DWNP',
              marketplaceName: 'Amazon Saudi Arabia (amazon.sa)',
              region: 'eu-west-1',
              endpoint: 'https://sellingpartnerapi-eu.amazon.com',
              readOnly: true,
              supportedRoles: ['Pricing (Product Listing & Offers)'],
              prohibitedOperations: [
                'Listings Write / Create',
                'Price Update / Feeds',
                'Inventory Mutate / FBA Feeds',
                'Order Changes / Account Edits',
              ],
              status: 'Backend server endpoint unreachable or pending restart',
              missingFields: ['SP_API_LWA_CLIENT_ID', 'SP_API_LWA_CLIENT_SECRET', 'SP_API_REFRESH_TOKEN'],
            });
            setIsLoading(false);
          }
        }
      } catch {
        if (!isCancelled) {
          setServerStatus({
            configured: false,
            marketplaceId: 'A17E79C6D8DWNP',
            marketplaceName: 'Amazon Saudi Arabia (amazon.sa)',
            region: 'eu-west-1',
            endpoint: 'https://sellingpartnerapi-eu.amazon.com',
            readOnly: true,
            supportedRoles: ['Pricing (Product Listing & Offers)'],
            prohibitedOperations: [
              'Listings Write / Create',
              'Price Update / Feeds',
              'Inventory Mutate / FBA Feeds',
              'Order Changes / Account Edits',
            ],
            status: 'Offline / Awaiting backend proxy startup',
            missingFields: ['SP_API_LWA_CLIENT_ID', 'SP_API_LWA_CLIENT_SECRET', 'SP_API_REFRESH_TOKEN'],
          });
          setIsLoading(false);
        }
      }
    }

    checkStatus();

    return () => {
      isCancelled = true;
    };
  }, [isOpen]);

  // Test read-only pricing query securely via server proxy
  const handleTestPricingQuery = async () => {
    try {
      setIsTesting(true);
      setTestResult(null);

      const res = await fetch('/api/amazon/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asins: ['B07NF84MTM', 'B08WPNQY2K'] }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({
          success: true,
          message: `Successfully received read-only pricing data for ${data.itemCount} ASIN(s) from Amazon.sa.`,
          data: data.data,
        });
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Server reported credentials are not configured yet.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: 'Network test failed: ' + (err.message || 'Server error'),
      });
    } finally {
      setIsTesting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-8">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  serverStatus?.configured ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              ></span>
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Amazon.sa SP-API Security &amp; Credential Verification
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Live Amazon SP-API Pricing Integration
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-xl leading-none p-1 cursor-pointer"
          >
            &times;
          </button>
        </div>

        {/* Security Architecture Compliance Banner */}
        <div className="my-4 bg-slate-900 text-white rounded-xl p-4 text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-bold flex items-center gap-1.5 text-emerald-400">
              <span>🛡️ Security Verification Status</span>
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                serverStatus?.configured
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              {isLoading
                ? 'Checking backend...'
                : serverStatus?.configured
                ? 'Server Configured (Secure)'
                : 'Awaiting Server Secrets'}
            </span>
          </div>

          <div className="space-y-2 text-slate-300 text-[11px] leading-relaxed">
            <div className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold shrink-0">✓</span>
              <span>
                <strong>Zero Browser Exposure:</strong> LWA Client Secret, SP-API Refresh Token, and AWS credentials are <u>never</u> exposed in frontend code, browser localStorage, sessionStorage, or network requests.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold shrink-0">✓</span>
              <span>
                <strong>Secure Backend Only:</strong> All token exchanges and SP-API queries execute exclusively on the server (<code>/api/amazon/*</code> proxy).
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold shrink-0">✓</span>
              <span>
                <strong>Minimum Required Permissions:</strong> Configured solely for read-only Pricing (<code>pricing/v0/competitivePrice</code>).
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold shrink-0">✓</span>
              <span>
                <strong>Zero Write Actions:</strong> Strictly prohibited from creating listings, updating prices, submitting feeds, or altering inventory.
              </span>
            </div>
          </div>
        </div>

        {/* Technical Target Specifications */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-4">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="text-[10px] uppercase font-bold text-slate-500 mb-0.5">Target Marketplace</div>
            <div className="font-semibold text-slate-900">Amazon Saudi Arabia (.sa)</div>
            <div className="font-mono text-slate-600 text-[11px] mt-0.5">Marketplace ID: A17E79C6D8DWNP</div>
            <div className="text-[10px] text-slate-500 mt-1">Endpoint: sellingpartnerapi-eu.amazon.com</div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="text-[10px] uppercase font-bold text-slate-500 mb-0.5">Access Role Constraint</div>
            <div className="font-semibold text-emerald-800">Pricing (Read-Only)</div>
            <div className="font-mono text-slate-600 text-[11px] mt-0.5">pricing/v0/competitivePrice</div>
            <div className="text-[10px] text-slate-500 mt-1">Listing, inventory, and account writes disabled</div>
          </div>
        </div>

        {/* Environment Secret Setup Instructions (Server-Side) */}
        <div className="space-y-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900">
              Server Environment Secrets Configuration
            </h3>
            <span className="text-[10px] text-slate-500">Configured in .env / server secrets</span>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            To enable live pricing queries, provide your credentials strictly as environment secrets on your backend server:
          </p>

          <div className="bg-slate-900 text-slate-100 p-3 rounded-lg font-mono text-[10px] space-y-1 overflow-x-auto">
            <div><span className="text-slate-500"># Server Environment Variables (Never commit secrets)</span></div>
            <div>SP_API_LWA_CLIENT_ID=&quot;amzn1.application-oa2-client.xxxxxxxx&quot;</div>
            <div>SP_API_LWA_CLIENT_SECRET=&quot;amzn1.oa2-cs.v1.xxxxxxxx&quot;</div>
            <div>SP_API_REFRESH_TOKEN=&quot;Atzr|IwEBIxxxxxxxx&quot;</div>
            <div>SP_API_REGION=&quot;eu-west-1&quot;</div>
            <div>SP_API_MARKETPLACE_ID=&quot;A17E79C6D8DWNP&quot;</div>
          </div>

          {serverStatus && serverStatus.missingFields.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-amber-900 text-[11px]">
              <span className="font-semibold">Pending Environment Secrets on Server:</span>
              <ul className="list-disc pl-4 mt-1 font-mono text-[10px] text-amber-800">
                {serverStatus.missingFields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Live Test Console */}
        <div className="mt-4 pt-3 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-900">Read-Only API Connection Test</div>
              <div className="text-[11px] text-slate-500">
                Tests server proxy pricing query without modifying any Amazon listings or prices.
              </div>
            </div>

            <button
              onClick={handleTestPricingQuery}
              disabled={isTesting}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors shadow-xs shrink-0"
            >
              {isTesting ? 'Testing Server Proxy...' : 'Test Read-Only Query'}
            </button>
          </div>

          {testResult && (
            <div
              className={`mt-3 p-3 rounded-xl border text-xs ${
                testResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="font-semibold mb-1">
                {testResult.success ? '✓ Query Successful' : 'ℹ️ Response Status'}
              </div>
              <div className="text-[11px]">{testResult.message}</div>
              {testResult.data && (
                <pre className="mt-2 p-2 bg-white rounded border border-emerald-200 font-mono text-[10px] text-emerald-950 overflow-x-auto max-h-32">
                  {JSON.stringify(testResult.data, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-5 pt-3 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
