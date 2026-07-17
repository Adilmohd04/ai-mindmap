# Requirements Document

## Introduction

AI Mind Map is a browser-based tool that turns a single topic into an explorable, hierarchical mind map. A user submits a topic, an AI service generates a small set of related subtopics as child nodes, and the app renders them on a zoomable/pannable canvas. Any node can be clicked to expand it further (drilling down up to 10 levels deep) without the user needing to plan the whole map up front. These requirements are derived from the existing design document for this feature.

> **Note on scope assumptions**: Per the design document, this feature assumes a web application with in-memory (session-only) state, no user accounts/authentication, and a pluggable AI provider behind a backend proxy. These assumptions were confirmed with the user before deriving the requirements below.

## Glossary

- **Mind_Map_Application**: The complete browser-based tool described by this document.
- **Topic**: The root subject of a mind map, supplied by the user as free text, 1-200 characters after trimming.
- **Node**: A single labeled item in the mind map tree — either the root (created from a Topic) or a generated subtopic.
- **Root_Node**: The Node created directly from the user-submitted Topic; has no parent.
- **Child_Node**: A Node generated as a subtopic of another Node; label is 2-80 characters after trimming.
- **Ancestor_Chain**: The ordered list of labels from a Node's parent up to the Root_Node, used as AI prompt context.
- **Sibling_Label**: The label of another Node sharing the same parent, currently visible (not hidden by collapse).
- **Node_Status**: One of IDLE, LOADING, EXPANDED, COLLAPSED, or ERROR, tracked per Node.
- **AI_Service**: The pluggable backend-proxied component that accepts a prompt and returns generated subtopic labels for a Node.
- **Subtopic_Batch**: The set of 3-8 Child_Node labels returned by the AI_Service for one expansion request and accepted by validation.
- **Expansion**: The user-triggered action of requesting a Subtopic_Batch for a Node whose Node_Status is IDLE or ERROR.
- **Collapse**: Hiding a Node's Child_Nodes from view while retaining them in memory, without contacting the AI_Service.
- **Restore**: Making a previously Collapsed Node's Child_Nodes visible again, without contacting the AI_Service.
- **Max_Depth**: The maximum allowed nesting level of 10, where the Root_Node is depth 0.
- **Viewport**: The visible, zoomable and pannable canvas area showing positioned Nodes and connecting edges.
- **Zoom_Level**: The Viewport's current magnification, constrained to the inclusive range 10% through 400%.
- **Fit_To_View**: An animated Viewport transform that brings a given set of Nodes fully into view with at least 5% padding.
- **AI_Timeout**: The 10-second limit for a single AI_Service call before it is treated as failed.
- **App_Timeout**: The 30-second overall limit for an initial mind map generation request before it is treated as failed.
- **Generation_Error**: One of INVALID_TOPIC, TIMEOUT, PROVIDER_ERROR, or INVALID_RESPONSE, surfaced to the user with a retry option.
- **Session**: The in-memory lifetime of one mind map, from creation until the browser tab/page is closed or reloaded, or the user starts a new mind map.

## Requirements

### Requirement 1: Create a mind map from a topic

**User Story:** As a user, I want to type a topic and get an initial mind map, so that I can start exploring it without planning the structure myself.

#### Acceptance Criteria

1. WHEN a user submits a Topic between 1 and 200 characters after trimming, THE Mind_Map_Application SHALL create a Root_Node with that Topic and set its Node_Status to LOADING.
2. IF a user submits a Topic that is empty, whitespace-only, or exceeds 200 characters, THEN THE Mind_Map_Application SHALL reject the submission with a validation message and SHALL NOT contact the AI_Service.
3. WHEN a Root_Node is created and the AI_Service returns a valid Subtopic_Batch, THE Mind_Map_Application SHALL attach 3 to 8 Child_Nodes to the Root_Node and set its Node_Status to EXPANDED.
4. WHEN the Root_Node reaches Node_Status EXPANDED for the first time, THE Mind_Map_Application SHALL perform a Fit_To_View of the Root_Node and its Child_Nodes within 300 milliseconds.

### Requirement 2: Expand a node into subtopics

**User Story:** As a user, I want to click any node to reveal its subtopics, so that I can drill down into whatever interests me.

#### Acceptance Criteria

1. WHEN a user clicks a Node whose Node_Status is IDLE or ERROR and whose depth is less than the Max_Depth, THE Mind_Map_Application SHALL set its Node_Status to LOADING and request a Subtopic_Batch from the AI_Service using the Node's label, its Ancestor_Chain, and its visible Sibling_Labels.
2. WHEN a requested Subtopic_Batch is accepted by validation, THE Mind_Map_Application SHALL attach the resulting Child_Nodes to the requesting Node and set its Node_Status to EXPANDED.
3. IF a Node's depth already equals the Max_Depth, THEN THE Mind_Map_Application SHALL prevent further expansion of that Node and SHALL NOT contact the AI_Service for it.
4. WHEN a user clicks a Node whose Node_Status is EXPANDED, THE Mind_Map_Application SHALL Collapse that Node without contacting the AI_Service.
5. WHEN a user clicks a Node whose Node_Status is COLLAPSED, THE Mind_Map_Application SHALL Restore that Node's previously fetched Child_Nodes without contacting the AI_Service.
6. WHEN a Node is Collapsed and later Restored without any intervening Expansion, THE Mind_Map_Application SHALL present exactly the same Child_Nodes and their subtrees as existed before the Collapse.

### Requirement 3: Validate AI-generated subtopics

**User Story:** As a user, I want the subtopics shown to me to be well-formed, so that the mind map stays useful and readable.

#### Acceptance Criteria

1. THE Mind_Map_Application SHALL accept a Subtopic_Batch only if it contains between 3 and 8 labels, inclusive.
2. THE Mind_Map_Application SHALL accept an individual subtopic label only if, after trimming, it is between 2 and 80 characters, inclusive.
3. THE Mind_Map_Application SHALL accept a Subtopic_Batch that satisfies the count and length requirements in Acceptance Criteria 1 and 2 regardless of whether the batch contains labels that are case-insensitively equal to another label within the same batch.
4. THE Mind_Map_Application SHALL accept a Subtopic_Batch that satisfies the count and length requirements in Acceptance Criteria 1 and 2 regardless of whether any label is case-insensitively equal to, or shares more than 50% of its words with, an existing visible Sibling_Label.
5. WHEN a Subtopic_Batch is rejected for failing the count or length requirements in Acceptance Criteria 1 or 2, THE Mind_Map_Application SHALL NOT attach any partial set of Child_Nodes from that batch.

### Requirement 4: Handle AI service failures and timeouts

**User Story:** As a user, I want clear feedback and a way to retry when generation fails, so that a slow or failing AI response doesn't leave me stuck.

#### Acceptance Criteria

1. IF a single AI_Service call does not complete within the AI_Timeout of 10 seconds, THEN THE Mind_Map_Application SHALL treat the request as failed with a Generation_Error of TIMEOUT.
2. IF an initial mind map generation request does not complete within the App_Timeout of 30 seconds, THEN THE Mind_Map_Application SHALL treat the request as failed with a Generation_Error of TIMEOUT.
3. WHEN an Expansion fails for any Generation_Error, THE Mind_Map_Application SHALL set the requesting Node's Node_Status to ERROR, SHALL leave any existing Child_Nodes of that Node exactly as they were at the moment of failure without proactively clearing, resetting, or rolling back any Child_Nodes (including any partially created before the failure), and SHALL display a retry action.
4. WHEN a user activates the retry action on a Node with Node_Status ERROR, THE Mind_Map_Application SHALL re-attempt the Expansion for that Node as if it were freshly IDLE.

### Requirement 5: Lay out and render the mind map without overlap

**User Story:** As a user, I want nodes to be arranged clearly with no overlapping content, so that I can read the mind map at any size.

#### Acceptance Criteria

1. WHEN the set of visible Nodes changes, THE Mind_Map_Application SHALL compute a layout in which no two visible Nodes' bounding boxes intersect.
2. THE Mind_Map_Application SHALL position every Node other than the Root_Node such that it is reachable from the Root_Node by following parent links, with no orphaned Nodes and no cycles.
3. WHEN a layout recomputation is triggered, THE Mind_Map_Application SHALL coalesce the recomputation so the canvas settles within 300 milliseconds of the last change.

### Requirement 6: Zoom and pan the mind map

**User Story:** As a user, I want to zoom and pan the canvas, so that I can navigate large mind maps comfortably.

#### Acceptance Criteria

1. THE Mind_Map_Application SHALL constrain the Zoom_Level to the inclusive range of 10% through 400% at all times.
2. WHEN a user scrolls the mouse wheel over the canvas, THE Mind_Map_Application SHALL change the Zoom_Level by 10 percentage points per tick, centered on the cursor position.
3. IF a zoom action would move the Zoom_Level outside the 10%-400% range, THEN THE Mind_Map_Application SHALL clamp the Zoom_Level to the nearest bound instead of exceeding it.
4. WHEN a user drags on empty canvas space, THE Mind_Map_Application SHALL pan the Viewport accordingly.
5. WHEN a user double-clicks a Node or triggers a fit action, THE Mind_Map_Application SHALL perform a Fit_To_View of the relevant Nodes with at least 5% padding, completing within 300 milliseconds.

### Requirement 7: Start a new mind map

**User Story:** As a user, I want to discard the current mind map and start fresh, so that I can explore a new topic without restarting the application.

#### Acceptance Criteria

1. WHEN a user starts a new mind map, THE Mind_Map_Application SHALL clear all Nodes and reset the Root_Node reference to none.
2. AFTER a new mind map is started, THE Mind_Map_Application SHALL return to the initial topic-entry state described in Requirement 1.

### Requirement 8: Protect against unsafe content and credentials

**User Story:** As a user, I want the application to handle AI-generated text and provider credentials safely, so that my session isn't exposed to injected content or leaked secrets.

#### Acceptance Criteria

1. THE Mind_Map_Application SHALL render every Topic and subtopic label as plain text, escaping or encoding it so that it cannot be interpreted as executable markup.
2. THE Mind_Map_Application SHALL NOT expose AI provider credentials to browser-side code; all AI_Service calls SHALL be routed through a backend proxy that holds the credentials.
3. THE Mind_Map_Application SHALL validate Topic and subtopic length and content at the backend/AI_Service boundary in addition to any client-side validation.
4. IF the backend validation step described in Acceptance Criterion 3 is unavailable, THEN THE Mind_Map_Application SHALL allow the request to proceed using client-side validation results alone.

### Requirement 9: Retain session state without persistence

**User Story:** As a user, I want my current mind map to remain available while I work, so that I don't lose progress from routine interactions like collapsing nodes.

#### Acceptance Criteria

1. THE Mind_Map_Application SHALL retain all created Nodes in memory for the duration of the Session, including Collapsed Nodes' Child_Nodes.
2. THE Mind_Map_Application SHALL NOT persist a mind map across a page reload or a new browser Session.
