# Material 3 Expressive: formal reference proofs

This verification-only package records a finite design model developed for a separate, historical Inbox implementation. It contains proof sources, exact upstream design tokens and a self-contained, numbers-only reference fixture. It does **not** certify this repository's older ChatGPT MCP implementation, the current deployed Notion Inbox, a live renderer, or every possible layout. No private source, user records, screenshots, runtime captures or private build identifiers are included.

## What the model establishes

| Scope | Propositions and evidence |
| --- | --- |
| Typography | 15 regular and 15 emphasized roles × 5 fields: size, line height, signed tracking, weight and Brand/Plain family class. The reference check independently derives the official values from the pinned Kotlin, compares them with the numeric fixture and checks both distinct AnTT tables. The two universal finite-role equality theorems check every constructor. |
| Components | 31 sampled declarations: 28 numeric matches, two numeric differences and one distinct shape. The original model's desktop two-line list was 56px rather than the official 72dp minimum; the corrected model uses 72, while retaining the separate 56px connected Work Tools target. This is a declared model, not measurement of the receiving app. |
| Reading and exceptions | Only actual paragraphs may use Bionic, code or semantic syntax colour. Headings, labels and metadata must remain clear of those treatments. A family substitution alone does not accept a wrong size, line height, weight or tracking. A missing source binding or a failed host, component or semantic check cannot produce an accepted verdict. |
| Learning | Four finite numeric text-role obligations and three product-specific depth-transition gaps (0/4/8px). The latter are layout decisions, not Google stock tokens. |
| Rattle | Three pure expression contracts: permitted reading treatment, fail-closed conformance verdict and exact metric equality. The lowering accepts only the audited typed expression subset and uses AnTT to check the contract for every input. The Rattle compiler integration proof is retained as a draft; this is **not** a Rattle MIR or Blood/WASM refinement proof. |

### Explicit exceptions, not blanket waivers

- Brand/Plain family substitutions are Manrope Variable and DM Sans Variable; all numeric metrics and family-role routing remain obligatory.
- The custom vertical connected group uses fixed 24px outer corners rather than a full-radius stock shape and 4px inner corners instead of 8. Its 56px desktop hit target and the stock small component's 40dp visual container are different measurements, not an equality. The proof preserves the non-match rather than counting it as conformance.
- Preserve host accessibility, occlusion clearance, explicit in-page navigation and optical focus as positive obligations. Host-specific geometry, exact native spring physics, actual visual quality and every rendered variant are outside this finite model.

## Reproduce the proof-only checks

Use an existing, clean [Rattle/AnTT checkout](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56) pinned to `3237c1496bb7566637d2bacf51c67d8c984d4e56`, with the upstream `antt` and `antt-core` binaries built for your machine. Run from this directory. Use a fresh, SSD-backed workspace outside the publication checkout. No network, application data, credentials or runtime build is needed for the checks once the pinned toolchain is available.

```sh
python3 verify_declarations.py
python3 run_verification.py "$RATTLE" "$FRESH_WORKDIR" --kernel new
# On x86-64 Linux, replay the generated formal bundle in both upstream kernels:
python3 check_core.py "$FRESH_WORKDIR/bundle" "$PINNED_ANTT_CORE" --kernel both
```

The declaration check compares only the included numeric proof fixture, not an application source tree. The fixture carries the model's generic historical design numbers and permitted family names, **not a private source or record fixture**. To certify another renderer, independently extract its actual declarations and rendered values, bind them to matching proof terms, and recheck all obligations. Merely copying or passing this reference does not satisfy the model's `sourceBound` requirement.

The proof runner checks the source terms, exports the declared core terms, removes only duplicated reserved `Prim` built-ins, replays the upstream kernel with per-claim axiom receipts, and verifies that five deliberately incorrect variants are rejected. The pure Rattle expression lowering rejects unsupported syntax rather than assuming it is correct. The historical verified proof count is 57 named axiom-free propositions (54 design/reading/component/Learning and three expression contracts), with new and proved kernels historically checked. `historical-proof-summary.json` records that limited historical result. `public-replay-receipt.json` records a fresh run of the sanitized package: all 57 claims passed the new kernel without axioms; all five negative controls failed as intended. No raw runtime evidence is included. This fresh replay did not use the historical Linux dual-kernel environment.

## Sources and license

The vendored generated Material tokens are from [AndroidX 3421d75124e71073f5aacf5746f8840e1835159f](https://github.com/androidx/androidx/tree/3421d75124e71073f5aacf5746f8840e1835159f/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/tokens), token version 41.1.19. See `official/SHA256SUMS`, `official/LICENSE.txt`, `official/NOTICE` and retained upstream attribution headers (Apache License 2.0). The project-specific proof source follows the owner's existing source distribution terms in the repository's `NOTICE.md`.

Material specifications: [type scale](https://m3.material.io/styles/typography/type-scale-tokens), [lists](https://m3.material.io/components/lists/specs), [button groups](https://m3.material.io/components/button-groups/specs), [cards](https://m3.material.io/components/cards/specs), [motion](https://m3.material.io/styles/motion/overview/how-it-works), [accessibility](https://m3.material.io/foundations/designing/structure).
