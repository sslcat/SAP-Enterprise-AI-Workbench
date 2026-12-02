namespace workbench;

using { cuid, managed } from '@sap/cds/common';

@assert.unique: { nameVersion: [name, version] }
entity PromptTemplates : cuid, managed {
  name          : String(100) @mandatory;
  version       : Integer default 1;
  systemPrompt  : LargeString;
  userPrompt    : LargeString @mandatory;
  model         : String(120);
  parameters    : LargeString;
}

entity RequestAudits : cuid, managed {
  kind          : String(30);
  status        : String(30);
  provider      : String(20);
  model         : String(120);
  deploymentId  : String(120);
  latencyMs     : Integer;
  inputTokens   : Integer;
  outputTokens  : Integer;
  providerHttpStatus : Integer;
  finishReason  : String(40);
  moduleStages  : String(250);
  errorCode     : String(50);
  outputShape   : String(30);
  correlationId : String(60);
}

entity IncidentReviews : cuid, managed {
  status        : String(30) default 'PENDING_REVIEW';
  category      : String(30);
  severity      : String(20);
  summary       : String(1000);
  actions       : LargeString;
  audit         : Association to RequestAudits;
  reviewedAt    : Timestamp;
  reviewerNote  : String(1000);
}

// Synthetic educational corpus only. Vectors remain in the local database.
entity KnowledgeDocuments : managed {
  key ID        : String(64);
  title         : String(160);
  category      : String(60);
  version       : Integer;
  contentHash   : String(64);
  text          : LargeString;
  status        : String(24);
}

entity KnowledgeChunks {
  key ID        : String(120);
  documentId    : String(64);
  version       : Integer;
  ordinal       : Integer;
  contentHash   : String(64);
  text          : LargeString;
  embeddingKey  : String(160);
}

entity EmbeddingCache {
  key ID        : String(160);
  provider      : String(20);
  model         : String(100);
  deploymentId  : String(120);
  dimensions    : Integer;
  vectorJson    : LargeString;
  inputTokens   : Integer;
}
