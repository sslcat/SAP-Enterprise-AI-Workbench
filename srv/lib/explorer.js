const { ResourceGroupApi, ScenarioApi, ExecutableApi, ConfigurationApi, DeploymentApi, ExecutionApi, ArtifactApi } = require('@sap-ai-sdk/ai-api');
const { credentialsAvailable } = require('../providers/sap');

function projectModel(model) {
  const version = model.versions?.find(item => item.isLatest) || model.versions?.[0];
  return { name: model.model, displayName: model.displayName || model.model, provider: model.provider, version: version?.name, deprecated: version?.deprecated, executableId: model.executableId };
}

async function explore() {
  if (!credentialsAvailable()) return { mode: 'unavailable', reason: 'No authorized AI Core binding is configured', resourceGroups: [], scenarios: [], executables: [], configurations: [], deployments: [], executions: [], artifacts: [], models: [] };
  const group = process.env.AI_RESOURCE_GROUP || 'default';
  const h = { 'AI-Resource-Group': group };
  const [groups, scenarios, configs, deployments, executions, artifacts, models] = await Promise.all([
    ResourceGroupApi.kubesubmitV4ResourcegroupsGetAll({ $top: 50 }).execute(),
    ScenarioApi.scenarioQuery(h).execute(),
    ConfigurationApi.configurationQuery({ $top: 100 }, h).execute(),
    DeploymentApi.deploymentQuery({ $top: 100 }, h).execute(),
    ExecutionApi.executionQuery({ $top: 50 }, h).execute(),
    ArtifactApi.artifactQuery({ $top: 50 }, h).execute(),
    ScenarioApi.scenarioQueryModels('foundation-models', h).execute().catch(() => ({ resources: [] }))
  ]);
  const scenarioItems = (scenarios.resources || []).slice(0, 30);
  const executableLists = await Promise.all(scenarioItems.map(s => ExecutableApi.executableQuery(s.id, {}, h).execute().catch(() => ({ resources: [] }))));
  // Project only operational metadata. Never expose service URLs, credentials, artifact data, or log contents.
  return {
    mode: 'sap', resourceGroup: group,
    resourceGroups: (groups.resources || []).map(x => ({ id: x.resourceGroupId || x.id })),
    scenarios: scenarioItems.map(x => ({ id: x.id, name: x.name, description: x.description })),
    executables: executableLists.flatMap((list, i) => (list.resources || []).map(x => ({ id: x.id, name: x.name, scenarioId: scenarioItems[i].id, versionId: x.versionId }))),
    configurations: (configs.resources || []).map(x => ({ id: x.id, name: x.name, scenarioId: x.scenarioId, executableId: x.executableId })),
    deployments: (deployments.resources || []).map(x => ({ id: x.id, status: x.status, configurationId: x.configurationId, scenarioId: x.scenarioId })),
    executions: (executions.resources || []).map(x => ({ id: x.id, status: x.status, configurationId: x.configurationId })),
    artifacts: (artifacts.resources || []).map(x => ({ id: x.id, name: x.name, kind: x.kind, scenarioId: x.scenarioId })),
    models: (models.resources || []).map(projectModel)
  };
}
module.exports = { explore, projectModel };
