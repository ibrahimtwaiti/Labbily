# 05a | Node Library — proposed semantic specification (61 nodes)
R: S9 §§9–10 names and categories; P: every field/type/port/error/test below is a proposed Labbily contract, not extracted internal code. Validate existing implementations before migration.
## Common behavior
All nodes use tenant context server-side, pinned workflow version, execution ID, correlation ID, node ID, branch/iteration, attempt and budget. Fields marked ? are optional; types id/ids scoped resource refs, expression/condition use 05 DSL, arrays/objects validated by domain schemas before publish. Default: required fields no implicit values; optional fields omitted unless configured; timeout/budget/retry caps inherit approved plan. No secrets in config. Node inputs/outputs below are semantic names, not full payload schemas; define final typed payloads from repo in P4 before publish. Outputs named with / indicate mutually exclusive ports unless explicitly fan-out. Errors follow 07 standardized envelope. Retry transient only; write side effects require stable idempotency key. Every node has at least one acceptance test plus shared security/entitlement tests.

## Trigger
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N01 Incoming Message | `channels?:ids;message_types?:strings;condition?:condition` | event | message,contact,conversation | invalid_event,blocked | duplicate webhook produces one run and blocked inbound never starts |
| N02 New Conversation | `channels?:ids;condition?:condition` | event | conversation,contact | invalid_event | existing conversation opened again does not start a new creation trigger |
| N03 New Customer | `source:enum(inbound,manual,any);channels?:ids;condition?:condition` | event | contact,source | invalid_source | manual source matches without a channel and inbound source carries channel |
| N04 Customer Updated | `fields:strings;condition?:condition` | event | contact,changed_fields | invalid_event | unrelated field changes do not trigger |
| N05 Tag Added | `tag_ids:ids;condition?:condition` | event | contact,tag_id | invalid_event | duplicate tag add does not create another logical event |
| N06 Conversation Status Changed | `from?:enum(active,archived,blocked);to:enum(active,archived,blocked);condition?:condition` | event | contact,conversation,old_status,new_status | invalid_transition | archive/reopen triggers match once; blocked remains separate flag |
| N07 Scheduled Trigger | `schedule:string;timezone:string;misfire:enum(skip,catch_up_once)` | schedule_event | scheduled_at,run_key | invalid_schedule | same scheduled instant cannot fire twice; DST handled |
| N08 Webhook Trigger | `subscription_id:id;input_schema:object` | verified_event | body,event_id | signature_invalid,schema_invalid | bad signature or replay does not enqueue |
| N09 Manual Trigger | `input_schema:object` | authorized_input | input | permission_denied,schema_invalid | authorized tester starts one run, cross-tenant ID denied |
| N10 AI Agent Trigger | `allowed_agent_ids:ids;input_schema:object` | agent_call | input,parent_execution_id | permission_denied,depth_exceeded | unlisted agent cannot invoke; parent budget respected |
| N11 Sub-Workflow Trigger | `input_schema:object;allowed_workflow_ids?:ids` | parent_call | input,parent_execution_id | permission_denied,depth_exceeded | only published tenant-approved parent invokes |

## Logic
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N12 IF / ELSE | `condition:condition` | context | true/false | condition_invalid | true and false ports exclusive; null distinct from missing |
| N13 Switch | `expression:expression;cases:array;default_port:string` | context | case/default | ambiguous_case | matching case only; no match uses default |
| N14 Router | `routes:array;mode:enum(first_match,all_matching);default_port:string` | context | route(s) | route_invalid | priority stable; all_matching forks only allowed paths |
| N15 Filter | `items:expression;condition:condition` | context | items,passed | type_mismatch | nonmatching elements dropped; input order preserved |
| N16 Merge | `strategy:enum(object_merge,concat,by_key);key?:string;conflict:enum(error,left,right)` | branch_outputs | merged | merge_conflict | collision handled according to declared policy |
| N17 Split | `items:expression;batch_size:integer` | context | items,batch_index | invalid_items,budget_exceeded | bounded batches preserve order and stable branch IDs |
| N18 Loop | `max_iterations:integer;items?:expression;condition?:condition` | context | body/done,iteration | iteration_limit | limit enforced even when condition never becomes false |
| N19 Parallel Branch | `branches:array;max_concurrency:integer` | context | branch_tokens | concurrency_limit | each branch gets unique token, shared budget capped |
| N20 Join | `mode:enum(all,any);branch_ids:ids;timeout_seconds:integer` | branch_results | joined,results | join_timeout,branch_failed | join releases once despite duplicate branch completion |
| N21 Error Handler | `codes?:strings;action:enum(route,stop);error_port:string` | error | handled,error_info | unhandled_error | classified error routed without leaking secrets |
| N22 Stop Execution | `reason?:string;outcome:enum(succeeded,cancelled,failed)` | context | terminal_status | invalid_outcome | downstream nodes never execute |

## Conversation
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N23 Send Message | `conversation_id:expression;text:expression;reply_to?:expression` | context | message_id,status | policy_denied,provider_unknown | expired window rejected and stable intent ID prevents duplicate send |
| N24 Send Template | `channel_id:expression;contact_id:expression;template_id:id;language:string;parameters:array` | context | message_id,status | template_not_usable,policy_denied | variable count and approval checked before provider call |
| N25 Send Media | `conversation_id:expression;attachment_refs:ids;caption?:expression` | context | message_ids,statuses | media_invalid,policy_denied | all attachment refs owned by tenant and capabilities enforced |
| N26 Send Interactive Message | `conversation_id:expression;content:object` | context | message_id,status | unsupported_capability,policy_denied | unsupported channel fails before sending |
| N27 Ask Question | `conversation_id:expression;question:expression;reply_schema:object;timeout_seconds:integer` | context | answer/timeout | policy_denied,invalid_reply | sends once then durable wait, valid response resumes once |
| N28 Wait for Reply | `conversation_id:expression;reply_schema?:object;timeout_seconds:integer` | context | reply/timeout | wait_expired | message from different conversation cannot resume run |
| N29 Assign Conversation | `conversation_id:expression;assignee_type:enum(member,team,agent,unassigned);assignee_id?:id` | context | contact_id,assignee | assignee_invalid,permission_denied | contact assignment and authorized conversation lists updated atomically |
| N30 Close Conversation | `conversation_id:expression;reason?:string` | context | contact_id,status | permission_denied | archive behavior follows contact policy; no deletion |
| N31 Reopen Conversation | `conversation_id:expression` | context | contact_id,status | blocked_contact | blocked contact cannot be reopened for sending |
| N32 Human Handoff | `conversation_id:expression;target_type:enum(previous,member,team,unassigned);target_id?:id;summary?:expression` | context | owner_epoch,assignee | no_eligible_member | handoff fences late AI sends and sends notification once |

## CRM
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N33 Find Customer | `query:object;limit:integer` | context | contacts | permission_denied | search scoped to tenant and bounded |
| N34 Create Customer | `name:expression;phone?:expression;email?:expression;fields?:object;duplicate:enum(return_existing,error)` | context | contact_id,created | validation_failed,duplicate_contact | retry returns same contact; unverified identities not merged silently |
| N35 Update Customer | `contact_id:expression;patch:object;overwrite:enum(missing_only,authorized)` | context | contact | validation_failed,permission_denied | missing-only preserves human-entered data |
| N36 Add Tag | `contact_id:expression;tag_ids:ids` | context | contact,added | tag_invalid | repeat is no-op and preserves existing tags |
| N37 Remove Tag | `contact_id:expression;tag_ids:ids` | context | contact,removed | tag_invalid,permission_denied | removes only selected permitted tags |
| N38 Update Custom Fields | `contact_id:expression;fields:object` | context | contact | field_type_invalid | archived field or incompatible value rejected |
| N39 Assign Customer | `contact_id:expression;assignee_type:enum(member,team,agent,unassigned);assignee_id?:id` | context | assignee | assignee_invalid | related conversations reflect contact-level assignment |
| N40 Create Note | `contact_id:expression;text:expression` | context | note_id | validation_failed | note is internal and idempotent |
| N41 Update Customer Status | `contact_id:expression;status?:enum(active,archived,blocked);stage_id?:id` | context | contact | invalid_transition,permission_denied | block requires privileged scope; stage belongs to tenant |

## AI
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N42 Run AI Agent | `agent_id:id;version_id:id;input_map:object;include_context:boolean;output_schema:object;timeout_seconds:integer;token_budget:integer;cost_budget?:number;mode:enum(return_only,authorized_send)` | context | success/failure,result,usage | budget_exceeded,permission_denied,agent_failed | pinned agent version, typed result, no duplicate direct send |
| N43 Classify Intent | `model_policy_id:id;input:expression;labels:strings;fallback_label:string;token_budget:integer` | context | label,usage | model_failed,schema_invalid | output must be declared label or fallback |
| N44 Generate Response | `model_policy_id:id;input:expression;instructions:string;token_budget:integer` | context | text,usage | model_failed,budget_exceeded | returns text only, no implicit delivery |
| N45 Summarize Conversation | `model_policy_id:id;conversation_id:expression;token_budget:integer` | context | summary,usage | permission_denied,budget_exceeded | authorized history only, summary capped |
| N46 Extract Structured Data | `model_policy_id:id;input:expression;output_schema:object;token_budget:integer` | context | data,usage | schema_invalid,budget_exceeded | invalid model output rejected |
| N47 Sentiment Analysis | `model_policy_id:id;input:expression;labels:strings;token_budget:integer` | context | label,usage | model_failed,schema_invalid | ambiguous result handled without unsupported certainty |
| N48 Translate Text | `model_policy_id:id;input:expression;target_locale:string;token_budget:integer` | context | text,usage | model_failed,budget_exceeded | target language selected and no action taken |
| N49 Knowledge Base Search | `knowledge_base_ids:ids;query:expression;top_k:integer;max_context_tokens:integer` | context | matches,provenance | permission_denied,index_not_ready | only authorized tenant chunks, cap result size |

## Integration
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N50 HTTP Request | `connector_id:id;method:enum(GET,POST,PUT,PATCH,DELETE);path:expression;body?:object;response_schema?:object;timeout_seconds:integer` | context | status,data | ssrf_denied,timeout,remote_error | reject private destination/redirect, use scoped credential refs |
| N51 API Connector | `connector_id:id;operation_id:string;arguments:object` | context | data | permission_denied,remote_error | operation allowlist and argument schema applied |
| N52 Webhook | `subscription_id:id;payload:object` | context | delivery_id,status | destination_denied,delivery_failed | sign outbound payload, stable delivery ID, retry bounded |
| N53 JSON Transformation | `mapping:object;output_schema:object` | context | data | schema_invalid | typed mapping only, no executable code |
| N54 External Integration | `integration_id:id;operation_id:string;arguments:object` | context | result | permission_denied,provider_error | revoked integration cannot execute |

## Execution & Timing
| ID / Node | Configuration | Inputs | Outputs/ports | Errors | Acceptance |
|---|---|---|---|---|---|
| N55 Delay | `duration_seconds:integer` | context | resumed_at | deadline_exceeded | persistent due_at, no active sleep, resume once |
| N56 Wait Until | `target_time?:expression;condition?:condition;timeout_seconds:integer;timezone?:string` | context | ready/timeout | wait_expired,invalid_time | requires event or durable schedule; no continuous polling |
| N57 Schedule | `schedule:string;timezone:string;input_map:object;target_workflow_id:id;misfire:enum(skip,catch_up_once)` | context | job_id | invalid_schedule,permission_denied | scheduled child runs once per occurrence within quota |
| N58 Retry | `max_attempts:integer;backoff_seconds:integer;max_backoff_seconds:integer;retryable_codes:strings` | error,context | retry/exhausted | not_retryable,deadline_exceeded | permanent policy error never retried; same intent ID |
| N59 Timeout | `duration_seconds:integer;scope:enum(node,branch,subflow)` | context | completed/timeout | deadline_exceeded | late completion cannot advance timed-out branch |
| N60 Execute Sub-Workflow | `workflow_id:id;version_id:id;input_map:object;output_schema:object;timeout_seconds:integer` | context | result/failure | depth_exceeded,permission_denied,schema_invalid | typed child result and budget/correlation inherited |
| N61 Return Result | `output_map:object;output_schema:object` | context | result | schema_invalid | result validated before parent resumes |
