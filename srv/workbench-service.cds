using { workbench as db } from '../db/schema';

@path: '/workbench'
service WorkbenchService @(requires: 'WorkbenchUser') {
  entity PromptTemplates as projection on db.PromptTemplates;
  @readonly entity RequestAudits as projection on db.RequestAudits;
  @readonly entity IncidentReviews as projection on db.IncidentReviews;
  @readonly entity KnowledgeDocuments as projection on db.KnowledgeDocuments;

  action chat(model: String, systemPrompt: LargeString, userPrompt: LargeString, historyJson: LargeString, temperature: Decimal(3,2), maxTokens: Integer) returns LargeString;
  action analyzeIncident(model: String, description: LargeString) returns LargeString;
  action retrieve(question: String, model: String) returns LargeString;
  @requires: 'WorkbenchEditor'
  action indexSyntheticCorpus() returns LargeString;
  @requires: 'WorkbenchEditor'
  action ingestSyntheticDocument(documentId: String, title: String, category: String, text: LargeString) returns LargeString;
  action knowledgeStatus() returns LargeString;
  action knowledgeSearch(question: String, mode: String, topK: Integer, threshold: Decimal(3,2)) returns LargeString;
  action knowledgeAsk(question: String, model: String, mode: String, topK: Integer, threshold: Decimal(3,2)) returns LargeString;
  action explore() returns LargeString;
  action capabilities() returns LargeString;
  action comparePrompts(model: String, promptA: LargeString, promptB: LargeString) returns LargeString;
  @requires: 'WorkbenchEditor'
  action savePromptVersion(name: String, systemPrompt: LargeString, userPrompt: LargeString, model: String) returns LargeString;
  action studioPreview(configJson: LargeString) returns LargeString;
  @requires: 'WorkbenchEditor'
  action studioRun(configJson: LargeString) returns LargeString;
  @requires: 'WorkbenchEditor'
  action nativePromptRegistry() returns LargeString;
  @requires: 'WorkbenchReviewer'
  action reviewIncident(ID: UUID, note: String) returns LargeString;
}

annotate WorkbenchService.PromptTemplates with @(restrict: [
  { grant: 'READ', to: 'WorkbenchUser' },
  { grant: ['CREATE','UPDATE','DELETE'], to: 'WorkbenchEditor' }
]);
