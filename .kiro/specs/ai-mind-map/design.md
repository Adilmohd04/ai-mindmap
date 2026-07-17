# Design Document: AI Mind Map

> **Assumptions flagged for confirmation**
> The original feature request ("Create the design for ai-mind-map") did not specify scope, platform, or AI provider. This design assumes:
> 1. **Product scope**: A web application where a user types a topic, the system uses an LLM to generate a root node plus 3-8 subtopic child nodes, and any node can be expanded further on click (up to 10 levels deep).
> 2. **Platform**: Browser-based single-page app (desktop + tablet, responsive down to 768px), not native mobile.
> 3. **AI provider**: Design treats the LLM as a pluggable `AI_Service` behind an interface (e.g., OpenAI/Anthropic/Bedrock-compatible), not tied to one vendor.
> 4. **Persistence**: In-memory session state only for this design (no database/save-to-account flow) — nodes persist for the session but are not saved across page reloads.
> 5. **No auth**: No user accounts or authentication layer in this design. If multi-user persistence or accounts are needed later, that is a separate feature.
>
> Please confirm or correct these before requirements/tasks are derived from this design.

## Overview

AI Mind Map is a browser-based tool that turns a single topic into an explorable, hierarchical mind map. A user submits a topic, an AI service generates a small set of related subtopics, and the app renders them as connected nodes on a zoomable/pannable canvas. Clicking any node triggers on-demand expansion: the app asks the AI service for that node's subtopics and grows the tree, letting users drill down as deep as they like without ever needing to plan the whole map up front.

The system is split into three logical layers: a **Canvas/Rendering layer** (layout, zoom/pan, visual styling), a **Mind Map State layer** (the node tree, expand/collapse state, request lifecycle per node), and an **AI Service layer** (prompt construction, LLM invocation, response parsing/validation). This separation keeps the AI integration swappable and the rendering logic testable independent of any real LLM calls.

## Architecture

```mermaid
graph TD
    U[User] -->|types topic / clicks node| UI[Mind Map UI]
    UI -->|dispatch actions| Store[Mind Map State Store]
    Store -->|expand request topic+context| Gen[Subtopic Generator]
    Gen -->|prompt| AI[AI Service Client]
    AI -->|HTTP request| LLM[LLM Provider API]
    LLM -->|raw completion| AI
    AI -->|parsed subtopics or error| Gen
    Gen -->|validated subtopics| Store
    Store -->|node tree + expand/collapse state| Layout[Layout Engine]
    Layout -->|positioned nodes/edges| Canvas[Canvas Renderer]
    Canvas -->|zoom/pan transform| Viewport[Viewport]
    Viewport -->|renders| U
```

**Layer responsibilities:**
- **Mind Map UI**: Topic input, node click handling, loading/error indicators, "new mind map" control.
- **Mind Map State Store**: Single source of truth for the node tree (`MindMap`), each node's `status` (idle/loading/expanded/collapsed/error), and depth tracking.
- **Subtopic Generator**: Orchestrates a single expansion request — builds the prompt context (parent topic + ancestor chain + existing sibling labels, used only as prompt context, not for filtering), calls the AI Service Client, validates the response shape, and enforces the 3-8 count, label length, and timeout.
- **AI Service Client**: Thin adapter around the LLM provider's API (auth, retries not required by default, timeout enforcement, error normalization).
- **Layout Engine**: Computes non-overlapping node positions (radial/tree layout) whenever the tree changes shape.
- **Canvas Renderer**: Draws nodes/edges, applies zoom/pan transforms, handles pointer/touch/wheel input.

## Sequence Diagrams

### Initial Mind Map Generation

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Mind Map UI
    participant Store as State Store
    participant Gen as Subtopic Generator
    participant AI as AI Service Client

    U->>UI: submit topic
    UI->>UI: validate topic (1-200 chars, non-blank)
    alt invalid
        UI-->>U: show validation message, keep focus
    else valid
        UI->>Store: createRootNode(topic)
        UI->>Store: setStatus(root, LOADING)
        Store-->>UI: show Loading_Indicator on root
        UI->>Gen: generateSubtopics(topic, ancestors=[], siblings=[])
        Gen->>AI: requestSubtopics(prompt, timeout=10s)
        alt success within 30s app-level timeout
            AI-->>Gen: raw subtopics
            Gen->>Gen: validate count (3-8), length
            Gen-->>Store: subtopics[]
            Store->>Store: attach 3-8 child nodes to root
            Store-->>UI: render nodes, clear Loading_Indicator
            UI->>UI: fit root + children in viewport (<=300ms)
        else timeout or error
            AI-->>Gen: error
            Gen-->>Store: expansionFailed(root)
            Store-->>UI: clear Loading_Indicator, show error + retry
        end
    end
```

### Node Expansion (click to drill down)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Mind Map UI
    participant Store as State Store
    participant Gen as Subtopic Generator

    U->>UI: click Node N
    UI->>Store: getStatus(N)
    alt N.status == EXPANDED
        Store->>Store: collapse(N) (hide children, keep in memory)
        Store-->>UI: re-render (children hidden)
    else N.status == COLLAPSED
        Store->>Store: restore(N) (show cached children, no AI call)
        Store-->>UI: re-render (children shown)
    else N.status == IDLE
        Store->>Store: setStatus(N, LOADING)
        Store-->>UI: show Loading_Indicator on N
        UI->>Gen: generateSubtopics(N.topic, ancestors(N), siblings=[])
        Gen-->>Store: subtopics[] or error
        alt success
            Store->>Store: attach children to N, setStatus(N, EXPANDED)
            Store-->>UI: render children, adjust layout (no overlap)
        else error/timeout
            Store->>Store: setStatus(N, ERROR)
            Store-->>UI: clear Loading_Indicator, show error + retry on N
        end
    end
```

## Components and Interfaces

### Component 1: MindMapStore

**Purpose**: Owns the node tree and per-node lifecycle state; the single source of truth the UI subscribes to.

**Interface**:
```pascal
INTERFACE MindMapStore
  PROCEDURE createRoot(topic: String) RETURNS NodeId
  PROCEDURE attachChildren(parentId: NodeId, labels: List<String>) RETURNS List<NodeId>
  PROCEDURE setStatus(nodeId: NodeId, status: NodeStatus)
  PROCEDURE collapse(nodeId: NodeId)
  PROCEDURE restore(nodeId: NodeId)
  FUNCTION getNode(nodeId: NodeId) RETURNS Node
  FUNCTION getAncestorChain(nodeId: NodeId) RETURNS List<String>
  FUNCTION getVisibleSiblingLabels(parentId: NodeId) RETURNS List<String>
  FUNCTION getDepth(nodeId: NodeId) RETURNS Integer
  FUNCTION reset() 
END INTERFACE
```

**Responsibilities**:
- Maintain node tree, parent/child edges, and expand/collapse/loading/error status per node
- Enforce max depth (10) and max child node cap referenced by layout/session rules
- Provide ancestor/sibling context needed for AI prompt construction

### Component 2: SubtopicGenerator

**Purpose**: Orchestrates one AI expansion request end-to-end, including validation of the AI's response against the acceptance rules (count, length).

**Interface**:
```pascal
INTERFACE SubtopicGenerator
  FUNCTION generateSubtopics(
    topic: String,
    ancestors: List<String>,
    existingSiblingLabels: List<String>
  ) RETURNS Result<List<String>, GenerationError>
END INTERFACE
```

**Responsibilities**:
- Build prompt from topic + ancestor chain (for context/relevance)
- Enforce 10s AI-service-level timeout and surface `TIMEOUT` error distinctly from `PROVIDER_ERROR`
- Validate returned subtopics: 3-8 items, 2-80 chars each (count and length only — duplicate or overlapping labels, whether within the batch or against `existingSiblingLabels`, do NOT cause rejection)
- Reject invalid input topics (empty/whitespace/>200 chars) before calling the AI

### Component 3: AIServiceClient

**Purpose**: Adapter isolating the specific LLM provider's API/SDK from the rest of the system.

**Interface**:
```pascal
INTERFACE AIServiceClient
  FUNCTION complete(prompt: String, timeoutMs: Integer) RETURNS Result<String, AIError>
END INTERFACE
```

**Responsibilities**:
- Issue the HTTP/SDK call to the configured LLM provider
- Enforce `timeoutMs` and map provider-specific errors to a normalized `AIError` (`TIMEOUT`, `RATE_LIMITED`, `PROVIDER_ERROR`)
- No prompt-construction or business-validation logic (kept in `SubtopicGenerator`)

### Component 4: LayoutEngine

**Purpose**: Computes 2D positions for all visible nodes/edges whenever the visible tree shape changes, guaranteeing no overlap.

**Interface**:
```pascal
INTERFACE LayoutEngine
  FUNCTION computeLayout(tree: MindMapSnapshot) RETURNS Map<NodeId, Position>
END INTERFACE
```

**Responsibilities**:
- Radial or tiered-tree layout algorithm assigning each visible node a non-overlapping position
- Deterministic given the same tree shape (stable layout when re-run without changes)
- Recomputes only the affected subtree's siblings when a node expands (avoid full-tree relayout thrash where possible)

### Component 5: CanvasRenderer / Viewport

**Purpose**: Renders positioned nodes/edges and manages zoom/pan/gesture input.

**Interface**:
```pascal
INTERFACE CanvasRenderer
  PROCEDURE render(positions: Map<NodeId, Position>, edges: List<Edge>)
  PROCEDURE zoomBy(deltaPercent: Float, centerPoint: Point)
  PROCEDURE panBy(deltaX: Float, deltaY: Float)
  PROCEDURE fitToNodes(nodeIds: List<NodeId>, paddingPercent: Float, durationMs: Integer)
  FUNCTION getZoomLevel() RETURNS Float
END INTERFACE
```

**Responsibilities**:
- Clamp zoom to [10%, 400%]; ignore further zoom-out/in attempts beyond bounds
- Wheel = 10%/tick zoom centered on cursor; drag-on-empty-space = pan; pinch = zoom on touch
- Animated fit-to-view within 300ms on new map generation or node double-click

## Data Models

### Model 1: Node

```pascal
STRUCTURE Node
  id: NodeId
  parentId: NodeId OR NULL
  label: String              -- 1-200 chars for root, 2-80 chars for generated children
  depth: Integer              -- 0 for root
  status: NodeStatus          -- IDLE | LOADING | EXPANDED | COLLAPSED | ERROR
  childIds: List<NodeId>      -- cached even when collapsed
  colorIndex: Integer         -- depth mod paletteSize, precomputed for rendering
END STRUCTURE

ENUM NodeStatus
  IDLE        -- never expanded, no children fetched
  LOADING     -- expansion request in flight
  EXPANDED    -- children fetched and visible
  COLLAPSED   -- children fetched but hidden
  ERROR       -- last expansion attempt failed, retry allowed
END ENUM
```

**Validation Rules**:
- `depth` <= 10 (Requirement: expansion supported to at least 10 levels; attempts beyond MAY be rejected by the Store)
- `label` length 2-80 for non-root nodes, 1-200 for the root's original topic
- `childIds` length between 3 and 8 once populated (never partially populated)

### Model 2: MindMapSnapshot

```pascal
STRUCTURE MindMapSnapshot
  rootId: NodeId OR NULL
  nodes: Map<NodeId, Node>
  totalNodeCount: Integer     -- used against the 500-node in-memory retention rule
END STRUCTURE
```

**Validation Rules**:
- `nodes` forms a single connected tree rooted at `rootId` (no orphans)
- `totalNodeCount` == count of entries in `nodes`

### Model 3: GenerationError / AIError

```pascal
ENUM GenerationError
  INVALID_TOPIC        -- empty/whitespace/>200 chars before calling AI
  TIMEOUT               -- exceeded 10s AI-service-level budget
  PROVIDER_ERROR        -- AI Service returned a failure
  INVALID_RESPONSE      -- AI response failed count/length validation
END ENUM
```

## Correctness Properties

These are universally-quantified invariants the implementation must satisfy, independent of any specific input:

### Property 1: Depth monotonicity
For every Node `n`, `n.depth == 0` if `n.parentId == NULL`, else `n.depth == getNode(n.parentId).depth + 1`.

**Validates: Requirements 2.1, 2.3**

### Property 2: Child count bounds
For every Node `n` whose `childIds` is non-empty, `3 <= length(n.childIds) <= 8`.

**Validates: Requirements 1.3, 3.1**

### Property 3: Duplicate/similarity detection is non-blocking

Duplicate labels within a batch, and labels that duplicate or exceed 50% word overlap with an existing visible Sibling_Label, are NOT invariants the system enforces — such a Subtopic_Batch is still accepted so long as it satisfies the count (3-8) and length (2-80) requirements. For every Node `p`, `attachChildren` MUST succeed for any batch of 3-8 labels each 2-80 chars, regardless of duplicate or overlapping content among `p.childIds` or against prior sibling labels. If duplicate/similarity detection is implemented at all (e.g., for informational UI hints), it MUST NOT cause batch rejection or alter `childIds`.

**Validates: Requirements 3.3, 3.4**

### Property 4: Status/child consistency
`n.status == EXPANDED` or `COLLAPSED` implies `n.childIds` is non-empty; `n.status == IDLE` implies `n.childIds` is empty.

**Validates: Requirements 2.2, 2.4, 2.5**

### Property 5: Collapse is non-destructive
Collapsing a Node never removes entries from `nodes`; `restore(n)` after `collapse(n)` yields the exact same `childIds` and their subtrees, with no new AI request issued.

**Validates: Requirements 2.4, 2.5, 2.6**

### Property 6: Zoom bounds
At all times, `10% <= viewport.zoomLevel <= 400%`; any `zoomBy` call that would exceed a bound clamps to that bound instead.

**Validates: Requirements 6.1, 6.3**

### Property 7: Layout non-overlap
For any computed layout, no two visible nodes' bounding boxes intersect.

**Validates: Requirements 5.1**

### Property 8: Tree connectivity
Every Node other than the root is reachable from `rootId` by following `parentId` links exactly once per hop (no cycles, no orphans).

**Validates: Requirements 5.2**

### Property 9: Reset completeness
After `reset()`, `nodes` is empty and `rootId` is `NULL`.

**Validates: Requirements 7.1**

## Algorithmic Pseudocode

### Expansion Algorithm

```pascal
ALGORITHM expandNode(store, generator, nodeId)
INPUT: store: MindMapStore, generator: SubtopicGenerator, nodeId: NodeId
OUTPUT: none (mutates store; UI observes status changes)

BEGIN
  node ← store.getNode(nodeId)

  IF node.status = EXPANDED THEN
    store.collapse(nodeId)
    RETURN
  END IF

  IF node.status = COLLAPSED THEN
    store.restore(nodeId)
    RETURN
  END IF

  ASSERT node.status = IDLE OR node.status = ERROR
  ASSERT store.getDepth(nodeId) < 10   -- max depth guard

  store.setStatus(nodeId, LOADING)

  ancestors ← store.getAncestorChain(nodeId)
  siblings ← store.getVisibleSiblingLabels(node.parentId)

  result ← generator.generateSubtopics(node.label, ancestors, siblings)

  IF result IS Error THEN
    store.setStatus(nodeId, ERROR)
    notifyUI(nodeId, result.error)
    RETURN
  END IF

  labels ← result.value
  ASSERT 3 <= length(labels) <= 8

  childIds ← store.attachChildren(nodeId, labels)
  store.setStatus(nodeId, EXPANDED)

  ASSERT length(childIds) = length(labels)
END
```

**Preconditions:**
- `nodeId` exists in `store`
- `node.status` is one of `IDLE`, `COLLAPSED`, `EXPANDED`, `ERROR` (never called while `LOADING`, since the UI disables re-click during load)
- `store.getDepth(nodeId) < 10`

**Postconditions:**
- On success: `node.status = EXPANDED`, `node.childIds` has 3-8 entries, each a valid `Node` at `depth = node.depth + 1`
- On failure: `node.status = ERROR`, `node.childIds` unchanged, UI notified with the specific `GenerationError`
- Collapse/restore branches never call `generator.generateSubtopics`

**Loop Invariants:** N/A (no loop; see `validateSubtopics` below for the loop-bearing sub-algorithm)

### Subtopic Validation Algorithm

```pascal
ALGORITHM validateSubtopics(rawLabels, existingSiblingLabels)
INPUT: rawLabels: List<String>, existingSiblingLabels: List<String>
OUTPUT: Result<List<String>, GenerationError>

BEGIN
  IF length(rawLabels) < 3 OR length(rawLabels) > 8 THEN
    RETURN Error(INVALID_RESPONSE)
  END IF

  accepted ← empty List<String>

  FOR each label IN rawLabels DO
    ASSERT allAcceptedAreValid(accepted)   -- loop invariant, see below

    trimmed ← trim(label)

    IF length(trimmed) < 2 OR length(trimmed) > 80 THEN
      RETURN Error(INVALID_RESPONSE)
    END IF

    accepted.add(trimmed)
  END FOR

  RETURN Success(accepted)
END
```

**Preconditions:**
- `rawLabels` is the raw, unvalidated list parsed from the AI response (may be malformed)
- `existingSiblingLabels` contains only currently-visible sibling labels (collapsed siblings excluded, per Requirement 4.6 scope); it is accepted as a parameter for potential informational use but MUST NOT influence acceptance/rejection

**Postconditions:**
- Returns `Success(accepted)` only if `3 <= length(accepted) <= 8` (post-trim) and every entry is 2-80 chars after trimming
- Duplicate labels within `accepted`, and labels duplicating or exceeding 50% word overlap with `existingSiblingLabels`, are permitted and do NOT cause rejection
- Returns `Error(INVALID_RESPONSE)` on the first count or length validation rule violation encountered (fail-fast, no partial acceptance)
- Never mutates `rawLabels` or `existingSiblingLabels`

**Loop Invariants:**
- At the top of each outer-loop iteration, `accepted` contains only labels that have already passed the length validation rule

### Layout Algorithm (Radial Tree, No Overlap)

```pascal
ALGORITHM computeRadialLayout(visibleTree, centerPoint)
INPUT: visibleTree: MindMapSnapshot (collapsed subtrees excluded), centerPoint: Point
OUTPUT: Map<NodeId, Position>

BEGIN
  positions ← empty Map<NodeId, Position>
  positions[visibleTree.rootId] ← centerPoint

  queue ← [visibleTree.rootId]

  WHILE queue is not empty DO
    ASSERT allQueuedNodesHavePositions(positions, queue)  -- loop invariant

    parentId ← queue.dequeue()
    parent ← visibleTree.nodes[parentId]
    visibleChildren ← filterVisible(parent.childIds, visibleTree)

    IF visibleChildren is not empty THEN
      angleStep ← (2 * PI) / length(visibleChildren)
      radius ← baseRadius * (parent.depth + 1)

      FOR i FROM 0 TO length(visibleChildren) - 1 DO
        childId ← visibleChildren[i]
        angle ← i * angleStep
        candidate ← polarToCartesian(positions[parentId], radius, angle)
        candidate ← resolveOverlap(candidate, positions)  -- nudge until no bbox intersects
        positions[childId] ← candidate
        queue.enqueue(childId)
      END FOR
    END IF
  END WHILE

  RETURN positions
END
```

**Preconditions:**
- `visibleTree` contains only nodes that should currently be rendered (collapsed subtrees pre-filtered out by the caller)
- `centerPoint` is a valid viewport coordinate

**Postconditions:**
- Every node in `visibleTree.nodes` has an entry in the returned `positions` map
- No two returned positions' node bounding boxes overlap (Correctness Property 7)
- Root is placed exactly at `centerPoint`

**Loop Invariants:**
- At the start of each `WHILE` iteration, every `NodeId` in `queue` already has a valid entry in `positions`
- `positions` never contains a position that intersects a previously-assigned position (maintained by `resolveOverlap`)

## Key Functions with Formal Specifications

### Function: zoomBy()

```pascal
FUNCTION zoomBy(currentZoom: Float, deltaPercent: Float) RETURNS Float
```

**Preconditions:**
- `currentZoom` is in `[0.10, 4.00]` (10%-400%)

**Postconditions:**
- Returns `clamp(currentZoom + deltaPercent, 0.10, 4.00)`
- If `currentZoom + deltaPercent < 0.10`, returns exactly `0.10`
- If `currentZoom + deltaPercent > 4.00`, returns exactly `4.00`
- No side effects; pure function of its inputs

**Loop Invariants:** N/A

### Function: fitToNodes()

```pascal
FUNCTION fitToNodes(nodeIds: List<NodeId>, positions: Map<NodeId, Position>, paddingPercent: Float) RETURNS ViewportTransform
```

**Preconditions:**
- `nodeIds` is non-empty and every id has an entry in `positions`
- `paddingPercent >= 0.05` (at least 5% padding per Requirement 3.4)

**Postconditions:**
- Returned transform's bounding box, once padding is applied, fully contains the bounding box of all `nodeIds`' positions
- Resulting zoom stays within `[0.10, 4.00]`; if the ideal fit-zoom would exceed bounds, clamps and centers instead

**Loop Invariants:** N/A (bounding-box reduction can be implemented via a single fold/reduce, not an invariant-bearing loop)

## Example Usage

```pascal
SEQUENCE  -- initial generation
  topic ← "Renewable Energy"
  rootId ← store.createRoot(topic)
  store.setStatus(rootId, LOADING)

  result ← generator.generateSubtopics(topic, ancestors = [], existingSiblingLabels = [])

  IF result IS Success THEN
    childIds ← store.attachChildren(rootId, result.value)
    store.setStatus(rootId, EXPANDED)
    canvas.fitToNodes([rootId] + childIds, paddingPercent = 0.05, durationMs = 300)
  ELSE
    store.setStatus(rootId, ERROR)
    ui.showError(rootId, result.error)
  END IF
END SEQUENCE

SEQUENCE  -- user clicks a Child_Node labeled "Solar Power"
  nodeId ← ui.getClickedNodeId()
  expandNode(store, generator, nodeId)  -- see Algorithm above; handles expand/collapse/restore
END SEQUENCE

SEQUENCE  -- user zooms with mouse wheel
  newZoom ← zoomBy(canvas.getZoomLevel(), deltaPercent = 0.10)
  canvas.applyZoom(newZoom, centerPoint = cursorPosition)
END SEQUENCE
```

## Error Handling

### Error Scenario 1: AI Service Timeout on Initial Generation

**Condition**: `AIServiceClient.complete` does not resolve within the 10s AI-level timeout, or the overall request exceeds the 30s app-level timeout.
**Response**: `SubtopicGenerator` returns `Error(TIMEOUT)`; the root node's `status` is set to `ERROR`; the `Loading_Indicator` is removed and an error message with a retry action is shown on/near the root.
**Recovery**: User clicks retry, which re-invokes `expandNode` for the root exactly as if it were freshly `IDLE`; no partial state is left behind.

### Error Scenario 2: AI Response Fails Validation (count/length)

**Condition**: `validateSubtopics` returns `Error(INVALID_RESPONSE)` because the AI returned fewer than 3 or more than 8 labels, or any label is shorter than 2 or longer than 80 characters after trimming. Duplicate labels within the batch, or labels duplicating/overlapping >50% with existing sibling labels, do NOT trigger this error — such batches are accepted per Requirement 3.3/3.4.
**Response**: The requesting node's `status` is set to `ERROR`; no partial child list is attached (all-or-nothing per Correctness Property 4).
**Recovery**: Retry re-sends the same request; implementations may optionally vary prompt sampling/temperature on retry, but this is not required by the design.

### Error Scenario 3: Expansion Attempted Beyond Max Depth

**Condition**: `store.getDepth(nodeId) >= 10` when expansion is attempted.
**Response**: The `expandNode` algorithm's precondition assertion fails; the UI SHOULD proactively disable click-to-expand affordance on nodes already at depth 10 rather than surface a runtime error.
**Recovery**: N/A — this is a preventable UI-state condition, not a runtime failure path.

### Error Scenario 4: Viewport Resize / Layout Thrash

**Condition**: Any layout recomputation is triggered, whether from a single node expansion/collapse, a viewport resize, or many concurrent expansions firing in quick succession.
**Response**: `LayoutEngine.computeLayout` is debounced/coalesced for every recomputation (not just rapid/repeated ones) so the canvas settles within 300ms of the last change, per the responsive-layout and canvas-transition timing constraints.
**Recovery**: N/A — purely a performance safeguard, not a user-facing error.

## Testing Strategy

### Unit Testing Approach

- `validateSubtopics`: table-driven tests covering count bounds (2, 3, 8, 9 items) and label length bounds (1, 2, 80, 81 chars), plus tests confirming batches with case-insensitive duplicate labels (within the batch or against existing siblings) or >50%-word-overlap with siblings are still ACCEPTED when count/length are valid.
- `computeRadialLayout`: tests asserting zero bounding-box overlap for trees of varying branching factor (3 vs 8 children) and depth (1, 5, 10 levels).
- `zoomBy`: boundary tests at exactly 10%, 4.00, and values that would overshoot each bound.
- `MindMapStore.collapse`/`restore`: assert `childIds` and subtree contents are byte-for-byte identical before collapse and after restore, and that no AI call is triggered by `restore`.

### Property-Based Testing Approach

Use property-based tests to check the Correctness Properties hold for arbitrary generated trees and operation sequences, not just hand-picked examples.

**Property Test Library**: fast-check (JavaScript/TypeScript) — chosen assuming a JS/TS implementation per the web-app scope; substitute Hypothesis (Python) or an equivalent if the implementation language differs.

Example properties to encode:
- For any sequence of `expandNode`/`collapse`/`restore` calls on a randomly generated tree shape, Correctness Properties 1, 2, 4, 5, and 8 hold after every step.
- For any list of 3-8 randomly generated valid labels (each 2-80 chars, including cases with intentional duplicates within the list or against a random existing-sibling list) fed through `validateSubtopics`, the function is deterministic, accepts the entire batch unchanged (Correctness Property 3), and never returns a partially-filtered list (either all pass or the whole batch is rejected for count/length only).
- For any sequence of `zoomBy` calls with arbitrary deltas, the resulting zoom is always within `[0.10, 4.00]` (Correctness Property 6).
- For any randomly generated tree (bounded depth <=10, branching 3-8), `computeRadialLayout` produces no overlapping bounding boxes (Correctness Property 7).

### Integration Testing Approach

- End-to-end test with a stubbed `AIServiceClient` (deterministic canned responses) exercising: submit topic → render root+children → click child → render grandchildren → collapse → restore → new mind map reset.
- Timeout-path integration test using a stubbed client that delays past 10s/30s to verify error UI and retry path without needing a real LLM call in CI.

## Performance Considerations

- AI calls are the dominant latency source (up to 10s per expansion); the UI must remain responsive (pan/zoom usable) while a request is in flight for a *different* node.
- Layout recomputation should be scoped to the affected branch where possible rather than recomputing the entire visible tree on every expansion, to keep interactions smooth as the map grows toward hundreds of nodes.
- The 500-node in-memory retention assumption (carried over from prior scoping) implies the renderer should avoid O(n²) work (e.g., in overlap resolution) as node count grows; a spatial index (grid/quadtree) is recommended once node counts exceed a few hundred.

## Security Considerations

- Topic and node-label text is user- and AI-generated; the renderer must treat all labels as untrusted strings and avoid unsanitized HTML injection when displaying them (encode/escape, do not use raw HTML rendering of AI output).
- The `AIServiceClient` must not expose provider API keys/secrets to the browser; API calls to the LLM provider should be proxied through a backend so credentials never reach client-side code.
- Input topic length/content is validated both client-side (UX) and at the `SubtopicGenerator`/backend boundary (defense in depth), since client-side validation alone is not trustworthy.
- If the backend/`AI_Service`-boundary validation step is unavailable (e.g., the proxy or backend validation service cannot be reached), the system SHALL proceed using the client-side validation results alone rather than blocking the request; it MUST NOT fail the request solely because backend-boundary validation could not be performed.

## Dependencies

- An LLM provider accessible via HTTP/SDK (vendor left open per the pluggable `AIServiceClient` interface — e.g., OpenAI, Anthropic, or a Bedrock-hosted model).
- A rendering approach for the canvas: either an HTML5 Canvas/SVG-based custom renderer or a graph-visualization library (e.g., a force/tree layout library) — not fixed by this design, since no frontend framework was specified in the request.
- A lightweight backend/API layer to proxy AI requests and keep provider credentials server-side (see Security Considerations).
