# BioCore model evaluation and release gate

This module checks the completeness and policy compliance of an evaluation report. It does not train models, calculate biometric metrics, certify a model, or replace independent review.

## Required evidence

Every task-specific model report must bind to the exact SHA-256 of its model artifact and approved dataset-manifest digest. It must identify immutable evaluation code and protocol revisions and the confidence-interval method.

The test partition must be identity-disjoint from training and validation, locked before evaluation, and identified by a digest. Train, validation and test participant-key digests must be distinct; the test digest must match the locked test-set record. Approved release criteria set minimum test subject and sample counts.

Task-specific metrics are mandatory:
- Face detection: miss rate and false-detection rate.
- Face embedding: false-accept rate, false-reject rate and equal-error rate.
- Face PAD: bona-fide false-reject rate plus APCER for print, display replay, mask and injection attacks.

Every metric includes its sample count, point estimate and 95% confidence interval. Release comparisons use the upper confidence bound for error rates, not only the point estimate.

Reports must include device-class and lighting subgroup results. Demographic attributes are not collected or used by this gate; any future use requires separate consent and privacy approval.

## Release criteria

There are deliberately no universal numeric biometric thresholds in this code. A separate, versioned release-criteria document must specify maximum error rates, minimum test and subgroup sample sizes, and rationale. It must be independently approved and referenced by the report. The gate rejects missing, unapproved or mismatched criteria.

A successful structural validation means only that the submitted evidence satisfies the declared schema and supplied policy. It is not proof that the reported measurements are true. Independent evaluators must reproduce or audit the measurements, inspect test-set integrity and approve the final report.

All tests use synthetic fixtures only. No participant images, video, biometric templates or real accuracy claims are included. Production inference remains disabled.
