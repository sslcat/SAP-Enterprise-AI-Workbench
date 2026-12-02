const { PromptTemplatesApi, OrchestrationConfigsApi } = require('@sap-ai-sdk/prompt-registry');

// Read-only facade: no create, update, delete, or substitute operation is exposed.
async function listNativePrompts(options = {}, api = PromptTemplatesApi) {
  if (process.env.AI_NATIVE_PROMPT_READ_APPROVED !== 'true') throw Object.assign(new Error('Native registry read is gated'), { code: 'APPROVAL_REQUIRED' });
  const group = options.resourceGroup || process.env.AI_RESOURCE_GROUP || 'default';
  if (!/^[\w.-]{1,64}$/.test(group)) throw new Error('Invalid resource group');
  const response = await api.listPromptTemplates({ scenario: 'sap-enterprise-ai-workbench', $top: 25, includeSpec: false }, { 'AI-Resource-Group': group }).execute();
  return { count: Math.min(response.count || 0, 25), templates: (response.resources || []).slice(0, 25).map(x => ({ name: x.name, version: x.version, scenario: x.scenario, isVersionHead: x.isVersionHead, managedBy: x.managedBy })) };
}
async function listNativeConfigurations(options = {}, api = OrchestrationConfigsApi) {
  if (process.env.AI_NATIVE_PROMPT_READ_APPROVED !== 'true') throw Object.assign(new Error('Native registry read is gated'), { code: 'APPROVAL_REQUIRED' });
  const group = options.resourceGroup || process.env.AI_RESOURCE_GROUP || 'default';
  if (!/^[\w.-]{1,64}$/.test(group)) throw new Error('Invalid resource group');
  const response = await api.listOrchestrationConfigs({ scenario: 'sap-enterprise-ai-workbench', $top: 25, includeSpec: false }, { 'AI-Resource-Group': group }).execute();
  return { count: Math.min(response.count || 0, 25), configurations: (response.resources || []).slice(0, 25).map(x => ({ name: x.name, version: x.version, scenario: x.scenario, isVersionHead: x.isVersionHead })) };
}
module.exports = { listNativePrompts, listNativeConfigurations };
