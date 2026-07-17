# Implementation Plan

## Overview

This plan implements the AI Mind Map feature per the approved design: a MindMapStore for tree/state, a SubtopicGenerator + AIServiceClient for AI-backed expansion (validated per Requirement 3), a LayoutEngine for non-overlapping positioning, and a CanvasRenderer/Viewport for zoom/pan/fit. Tasks proceed bottom-up (types → store → validation → AI client → orchestration → UI wiring → layout → rendering → end-to-end wiring) so each layer can be unit/property tested before the next depends on it.

## Task Dependency Graph

```mermaid
graph TD
    T1[1. Project structure & core types] --> T2[2. MindMapStore]
    T1 --> T3[3. Subtopic validation]
    T2 --> T6[6. Node expansion algorithm & UI wiring]
    T3 --> T5[5. SubtopicGenerator orchestration]
    T4[4. AIServiceClient & backend proxy] --> T5
    T5 --> T6
    T2 --> T7[7. LayoutEngine]
    T6 --> T7
    T7 --> T8[8. CanvasRenderer / Viewport]
    T2 --> T9[9. Safe rendering of AI-generated text]
    T2 --> T10[10. Start new mind map flow]
    T6 --> T11[11. Wire end-to-end app flow]
    T7 --> T11
    T8 --> T11
    T9 --> T11
    T10 --> T11
```

```json
{
  "waves": [
    { "wave": 1, "tasks": ["1"] },
    { "wave": 2, "tasks": ["2", "3", "4"] },
    { "wave": 3, "tasks": ["5", "9", "10"] },
    { "wave": 4, "tasks": ["6"] },
    { "wave": 5, "tasks": ["7"] },
    { "wave": 6, "tasks": ["8"] },
    { "wave": 7, "tasks": ["11"] }
  ]
}
```

## Tasks

- [ ] 1. Set up project structure and core types
  - Create frontend project scaffold (build tool, TypeScript config, test runner with fast-check available)
  - Define `Node`, `NodeStatus`, `MindMapSnapshot`, `GenerationError`, `AIError` types per design Data Models
  - _Requirements: 1.1, 3.1, 4.1_

- [ ] 2. Implement MindMapStore
  - [ ] 2.1 Implement core tree operations
    - Implement `createRoot`, `attachChildren`, `setStatus`, `getNode`, `getDepth`, `reset`
    - Implement `getAncestorChain` and `getVisibleSiblingLabels`
    - _Requirements: 1.1, 1.3, 2.1, 2.2, 7.1, 9.1_
  - [ ] 2.2 Implement collapse/restore without data loss
    - Implement `collapse` (hide children, retain in memory) and `restore` (show cached children, no AI call)
    - _Requirements: 2.4, 2.5, 2.6, 9.1_
  - [ ] 2.3 Write property test for tree invariants
    - Generate random sequences of createRoot/attachChildren/collapse/restore/reset operations
    - Assert Correctness Properties 1 (depth monotonicity), 4 (status/child consistency), 5 (collapse non-destructive), 8 (tree connectivity), 9 (reset completeness) hold after every step
    - _Requirements: 2.6, 5.2, 7.1, 9.1_
  - [ ] 2.4 Write unit tests for MindMapStore
    - Test max-depth guard (depth 10 blocks further expansion) and reset() clearing all nodes
    - _Requirements: 2.3, 7.1_

- [ ] 3. Implement Subtopic validation
  - [ ] 3.1 Implement `validateSubtopics` algorithm
    - Enforce 3-8 batch size and 2-80 char label length (post-trim) only; duplicate labels within the batch and labels that duplicate or exceed 50% word overlap with a visible sibling label MUST NOT cause rejection
    - Implement fail-fast, all-or-nothing acceptance based solely on count/length (no partial batches)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [ ] 3.2 Write property test for subtopic validation
    - Generate random label batches (varying count, length, and including intentional duplicates within the batch and duplicates/>50%-word-overlap against a random sibling list) and assert: any batch meeting the count (3-8) and length (2-80) requirements is always fully accepted unchanged regardless of duplication or overlap, rejection occurs only for count or length violations, and the function is deterministic for the same input
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [ ] 3.3 Write unit tests for validation boundaries
    - Table-driven tests at exact boundaries: batch size 2/3/8/9, label length 1/2/80/81 chars
    - _Requirements: 3.1, 3.2_

- [ ] 4. Implement AIServiceClient and backend proxy
  - [ ] 4.1 Implement backend proxy endpoint holding provider credentials
    - Route all AI calls through a backend endpoint; ensure no provider credentials are present in browser-side code or bundles
    - Validate topic/subtopic length and content server-side in addition to client-side checks
    - _Requirements: 8.2, 8.3_
  - [ ] 4.2 Implement `AIServiceClient.complete`
    - Issue request to configured LLM provider, enforce `AI_Timeout` (10s), normalize errors to TIMEOUT/RATE_LIMITED/PROVIDER_ERROR
    - _Requirements: 4.1_
  - [ ] 4.3 Write integration tests with a stubbed AI client
    - Verify normalized error mapping and 10s timeout behavior using a deterministic stub (no real LLM call)
    - _Requirements: 4.1, 4.2_

- [ ] 5. Implement SubtopicGenerator orchestration
  - [ ] 5.1 Implement `generateSubtopics`
    - Reject invalid topics (empty/whitespace/>200 chars) before calling AI
    - Build prompt from topic + ancestor chain, call `AIServiceClient.complete`, apply `validateSubtopics` to the result
    - Enforce overall 30s `App_Timeout` for the initial generation request
    - _Requirements: 1.1, 1.2, 4.1, 4.2, 8.3_
  - [ ] 5.2 Write unit tests for generator error paths
    - Test INVALID_TOPIC, TIMEOUT, PROVIDER_ERROR, INVALID_RESPONSE are each surfaced distinctly
    - _Requirements: 4.1, 4.2, 4.3_

- [ ] 6. Implement node expansion algorithm and UI wiring
  - [ ] 6.1 Implement `expandNode` (expand/collapse/restore dispatch)
    - Wire click handling to dispatch collapse/restore/expand per current Node_Status, per Algorithmic Pseudocode in design
    - Set LOADING before request, EXPANDED on success, ERROR on failure with unchanged children
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 4.3_
  - [ ] 6.2 Implement retry action on ERROR nodes
    - Retry re-invokes expansion as if freshly IDLE, no leftover partial state
    - _Requirements: 4.3, 4.4_
  - [ ] 6.3 Write integration test for full expand/collapse/restore/retry flow
    - Using a stubbed AIServiceClient: submit topic → render root+children → expand child → collapse → restore → trigger error → retry
    - _Requirements: 2.1-2.6, 4.3, 4.4_

- [ ] 7. Implement LayoutEngine
  - [ ] 7.1 Implement `computeRadialLayout` with overlap resolution
    - Implement BFS positioning with `resolveOverlap` nudging per design pseudocode
    - _Requirements: 5.1, 5.2_
  - [ ] 7.2 Implement layout recomputation coalescing/debouncing
    - Debounce recomputation triggers (resize, concurrent expansions) so canvas settles within 300ms of last change
    - _Requirements: 5.3_
  - [ ] 7.3 Write property test for layout non-overlap and connectivity
    - Generate random trees (depth <=10, branching 3-8, with some nodes collapsed) and assert Correctness Properties 7 (no bounding-box overlap) and 8 (connectivity, no cycles/orphans) hold for the computed layout
    - _Requirements: 5.1, 5.2_

- [ ] 8. Implement CanvasRenderer / Viewport
  - [ ] 8.1 Implement zoom with clamping
    - Implement `zoomBy` as a pure function clamped to [10%, 400%]; wire mouse wheel (10%/tick, centered on cursor)
    - _Requirements: 6.1, 6.2, 6.3_
  - [ ] 8.2 Write property test for zoom clamping
    - Generate arbitrary sequences of zoomBy deltas from arbitrary starting zoom levels; assert result always stays within [0.10, 4.00] (Correctness Property 6)
    - _Requirements: 6.1, 6.3_
  - [ ] 8.3 Implement pan and fit-to-view
    - Implement drag-to-pan on empty canvas space and `fitToNodes` with >=5% padding, animated within 300ms
    - Trigger fit-to-view on first root expansion and on double-click/fit action
    - _Requirements: 1.4, 6.4, 6.5_
  - [ ] 8.4 Write unit tests for fitToNodes bounds
    - Assert returned transform's padded bounding box contains all target nodes and resulting zoom stays within [0.10, 4.00]
    - _Requirements: 6.5_

- [ ] 9. Implement safe rendering of AI-generated text
  - Render all topic/subtopic labels as escaped/encoded plain text (no raw HTML rendering of AI output)
  - _Requirements: 8.1_

- [ ] 10. Implement "start new mind map" flow
  - Wire a UI control to call `store.reset()` and return the app to the initial topic-entry state
  - _Requirements: 7.1, 7.2_

- [ ] 11. Wire end-to-end application flow and session behavior
  - [ ] 11.1 Integrate topic submission, generation, expansion, layout, and viewport into the main app shell
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [ ] 11.2 Write end-to-end integration test covering full session lifecycle
    - Submit topic → drill down multiple levels → collapse/restore → resize window → start new mind map → verify no persistence across reload
    - _Requirements: 7.1, 7.2, 9.1, 9.2_

## Notes

- Property-based tests (marked as such above) use fast-check per the design's Testing Strategy; all other test tasks are unit or integration tests using representative examples.
- AI provider integration tasks (4.1, 4.2) require a backend/proxy layer; no provider credentials should ever be added to frontend code.
- Tasks 2.3, 3.2, 7.3, and 8.2 are PBT tasks validating Correctness Properties 1, 2, 4, 5, 6, 7, 8, 9 from design.md.
