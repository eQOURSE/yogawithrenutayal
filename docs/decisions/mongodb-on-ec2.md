# MongoDB on EC2 for staging and production

**Status** — Approved by the project owner for Task 7. Private network provisioning and deployment verification are pending.

**Scope** — FR-003 and FR-109–FR-115 depend on the MongoDB data layer. The decision also applies to the other backend modules that share it.

Staging and production use MongoDB 8.0 replica sets on separate private EC2 infrastructure in Mumbai. This replaces the Atlas M10 candidate in the Phase 0 architecture. The current MongoDB driver, transactions, indexes, and migrations remain the application contract. Firebase remains responsible for phone authentication and push notifications.

The API and jobs continue to run in separate staging and production deployments on `yoga-main-api`. Lightsail reaches the databases through regional VPC peering. The databases have no public addresses. MongoDB ingress is limited to the application host and the members of its own environment's replica set. Administrative access uses AWS Systems Manager. Each environment has its own encrypted storage, backup policy, TLS configuration, runtime credentials, and migration credentials. The runtime role can insert and read audit events and update the audit chain. Audit event updates and deletions require a separate administrative path.

Start with staging. Run migrations and verify replica-set transactions, backup restoration, API readiness, and the agreed staging smoke checks before promoting the release. Validate production failover and restore before enabling production traffic. The engineering team owns MongoDB patching, monitoring, capacity, and restore exercises.

Amazon DocumentDB can be evaluated separately. Its transaction and retry behavior differs from MongoDB and would require a dedicated compatibility check against the backend migrations and integration suite.

[AWS Lightsail VPC peering](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-faq-instances.html) · [MongoDB replica-set administration](https://www.mongodb.com/docs/manual/administration/replica-sets/) · [Amazon DocumentDB transaction limitations](https://docs.aws.amazon.com/documentdb/latest/devguide/transactions.html)
