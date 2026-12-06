# Public API inventory — evidence, not Labbily contract

OpenAPI 3.0.0, public API v1.0. 42 operations, 28 paths, 45 schemas. No published management routes for AI agents or workflows in this file.

| Group | Method | Path | Operation | Request | Success |
|---|---|---|---|---|---|
| Contacts | GET | `/v1/contacts` | List contacts | — | 200:PublicContactListDoc |
| Contacts | POST | `/v1/contacts` | Create a contact | PublicCreateContactDoc | 201:PublicContactDoc |
| Contacts | GET | `/v1/contacts/{contactId}` | Retrieve a contact | — | 200:PublicContactDoc |
| Contacts | PATCH | `/v1/contacts/{contactId}` | Update a contact | PublicUpdateContactDoc | 200:PublicContactDoc |
| Contacts | DELETE | `/v1/contacts/{contactId}` | Delete a contact | — | 204:— |
| Contacts | POST | `/v1/contacts/{contactId}/tags/{tagId}` | Add a tag | — | 200:PublicContactDoc |
| Contacts | DELETE | `/v1/contacts/{contactId}/tags/{tagId}` | Remove a tag | — | 200:PublicContactDoc |
| Contacts | PUT | `/v1/contacts/{contactId}/stage` | Set the stage | PublicSetStageDoc | 200:PublicContactDoc |
| Contacts | POST | `/v1/contacts/{contactId}/block` | Block a contact | — | 200:PublicContactDoc |
| Contacts | POST | `/v1/contacts/{contactId}/unblock` | Unblock a contact | — | 200:PublicContactDoc |
| Contact Comments | POST | `/v1/contact-comments` | Create a comment on a contact | PublicCreateContactCommentDoc | 201:PublicContactCommentDoc |
| Conversations | GET | `/v1/conversations` | List conversations | — | 200:PublicConversationListDoc |
| Conversations | POST | `/v1/conversations` | Open a conversation | PublicCreateConversationDoc | 201:PublicConversationDoc |
| Conversations | GET | `/v1/conversations/count` | Count conversations | — | 200:PublicConversationCountDoc |
| Conversations | GET | `/v1/conversations/{conversationId}/media` | List media in a conversation | — | 200:PublicConversationMediaListDoc |
| Messages | GET | `/v1/messages` | List messages | — | 200:PublicMessageListDoc |
| Messages | POST | `/v1/messages` | Send a message | PublicSendMessageDoc | 201:PublicSentMessageDoc |
| Messages | POST | `/v1/messages/reactions` | React to a message | PublicSendReactionDoc | 200:PublicReactionResultDoc |
| Tags | GET | `/v1/tags` | List tags | — | 200:PublicTagListDoc |
| Tags | POST | `/v1/tags` | Create a tag | PublicCreateTagDoc | 201:PublicTagDoc |
| Tags | PATCH | `/v1/tags/{tagId}` | Update a tag | PublicUpdateTagDoc | 200:PublicTagDoc |
| Tags | DELETE | `/v1/tags/{tagId}` | Delete a tag | — | 204:— |
| Contact Stages | GET | `/v1/contact-stages` | List stages | — | 200:PublicContactStageListDoc |
| Contact Stages | POST | `/v1/contact-stages` | Create a stage | PublicCreateContactStageDoc | 201:PublicContactStageDoc |
| Users | GET | `/v1/users` | List members | — | 200:PublicUserListDoc |
| Channels | GET | `/v1/channels` | List channels | — | 200:PublicChannelListDoc |
| WhatsApp templates | GET | `/v1/whatsapp-templates` | List message templates | — | 200:PublicTemplateListDoc |
| WhatsApp templates | POST | `/v1/whatsapp-templates/send` | Send a template message | PublicSendTemplateDoc | 201:PublicSentTemplateDoc |
| Webhooks | GET | `/v1/webhooks` | List webhook subscriptions | — | 200:PublicWebhookListDoc |
| Webhooks | POST | `/v1/webhooks` | Create a webhook subscription | PublicCreateWebhookDoc | 201:PublicCreatedWebhookDoc |
| Webhooks | DELETE | `/v1/webhooks/{id}` | Delete a webhook subscription | — | 204:— |
| Segments | GET | `/v1/segments` | List segments | — | 200:PublicSegmentListDoc |
| Segments | POST | `/v1/segments` | Create a segment | PublicCreateSegmentDoc | 201:PublicSegmentDoc |
| Quick Replies | GET | `/v1/quick-replies` | List quick replies | — | 200:PublicQuickReplyListDoc |
| Quick Replies | POST | `/v1/quick-replies` | Create a quick reply | PublicCreateQuickReplyDoc | 201:PublicQuickReplyDoc |
| Custom Fields | GET | `/v1/custom-fields` | List custom fields | — | 200:PublicCustomFieldListDoc |
| Custom Fields | POST | `/v1/custom-fields` | Create a custom field | PublicCreateCustomFieldDoc | 201:PublicCustomFieldDoc |
| Custom Fields | PATCH | `/v1/custom-fields/{customFieldId}` | Update a custom field | PublicUpdateCustomFieldDoc | 200:PublicCustomFieldDoc |
| Custom Fields | PATCH | `/v1/custom-fields/{customFieldId}/archive` | Archive a custom field | — | 200:PublicCustomFieldDoc |
| Custom Fields | PATCH | `/v1/custom-fields/{customFieldId}/restore` | Restore an archived custom field | — | 200:PublicCustomFieldDoc |
| Broadcasts | GET | `/v1/broadcasts` | List broadcasts | — | 200:PublicBroadcastListDoc |
| Broadcasts | POST | `/v1/broadcasts` | Send a broadcast | PublicSendBroadcastDoc | 201:PublicSentBroadcastDoc |

## Schema inventory (field names only)

- `PublicContactListDoc`: data, page, limit, total, totalPages, hasNext, hasPrev ; required: data, page, limit, total, totalPages, hasNext, hasPrev
- `PublicCreateContactDoc`: name, avatar, email, phone, assigneeId, stageId, tagIds ; required: name, avatar, phone
- `PublicContactDoc`: id, name, phone, email, avatar, status, isBlocked, sourceMethod, assigneeId, stageId, tags, customFields, createdAt, updatedAt, lastInteractionAt ; required: id, name, phone, email, avatar, status, isBlocked, sourceMethod, assigneeId, stageId, tags, customFields, createdAt, updatedAt, lastInteractionAt
- `PublicUpdateContactDoc`: name, avatar, email, phone, assigneeId, tagIds, stageId, status, channelId, channelType, customFields ; required: avatar, email, assigneeId, customFields
- `PublicSetStageDoc`: stageId ; required: stageId
- `PublicCreateContactCommentDoc`: contactId, parentId, content, attachments ; required: contactId, content
- `PublicContactCommentDoc`: id, contactId, parentId, content, mentionedUserIds, attachments, author, isAi, createdAt, editedAt ; required: id, contactId, parentId, content, mentionedUserIds, attachments, author, isAi, createdAt, editedAt
- `PublicConversationListDoc`: data, page, limit, hasNext ; required: data, page, limit, hasNext
- `PublicConversationCountDoc`: count ; required: count
- `PublicCreateConversationDoc`: contactId, channelId ; required: contactId, channelId
- `PublicConversationDoc`: id, platformType, channelId, contacts, lastMessage, lastMessageAt, lastMessageIsOutgoing, unreadCount ; required: id, platformType, channelId, contacts, lastMessage, lastMessageAt, lastMessageIsOutgoing, unreadCount
- `PublicConversationMediaListDoc`: data, page, limit, total, hasNext ; required: data, page, limit, total, hasNext
- `PublicMessageListDoc`: data, page, limit, hasNext ; required: data, page, limit, hasNext
- `PublicSendMessageDoc`: conversationId, contactId, text, attachment, replyToMessageId ; required: conversationId, contactId, attachment
- `PublicSentMessageDoc`: id, conversationId ; required: id, conversationId
- `PublicSendReactionDoc`: conversationId, contactId, messagePlatformId, emoji ; required: conversationId, contactId, messagePlatformId, emoji
- `PublicReactionResultDoc`: success ; required: success
- `PublicTagListDoc`: data, page, limit, total, totalPages, hasNext, hasPrev ; required: data, page, limit, total, totalPages, hasNext, hasPrev
- `PublicCreateTagDoc`: name, color ; required: name
- `PublicTagDoc`: id, name, color, sortOrder, uses, createdAt, updatedAt ; required: id, name, color
- `PublicUpdateTagDoc`: name, color ; required: none declared
- `PublicContactStageListDoc`: data ; required: data
- `PublicCreateContactStageDoc`: name, color, description, isInProgress ; required: name, color
- `PublicContactStageDoc`: id, name, description, color, sortOrder, badge, isInProgress, createdAt, updatedAt ; required: id, name, description, color, sortOrder, badge, isInProgress, createdAt, updatedAt
- `PublicUserListDoc`: data, page, limit, total, totalPages, hasNext, hasPrev ; required: data, page, limit, total, totalPages, hasNext, hasPrev
- `PublicChannelListDoc`: data ; required: data
- `PublicTemplateListDoc`: data, page, limit, total, totalPages, hasNext, hasPrev ; required: data, page, limit, total, totalPages, hasNext, hasPrev
- `PublicSendTemplateDoc`: conversationId, contactId, templateId, bodyParameters, headerTextParameter, headerMediaKey, urlButtonParameters ; required: conversationId, contactId, templateId
- `PublicSentTemplateDoc`: messageId, status, conversationId ; required: messageId, status, conversationId
- `PublicWebhookListDoc`: data ; required: data
- `PublicCreateWebhookDoc`: url, events ; required: url, events
- `PublicCreatedWebhookDoc`: id, url, events, isActive, lastDeliveryAt, createdAt, secret ; required: id, url, events, isActive, lastDeliveryAt, createdAt, secret
- `PublicSegmentListDoc`: data ; required: data
- `PublicCreateSegmentDoc`: name, filters ; required: name, filters
- `PublicSegmentDoc`: id, name, filters, createdAt, updatedAt ; required: id, name, filters, createdAt, updatedAt
- `PublicQuickReplyListDoc`: data, total, nextPage ; required: data, total, nextPage
- `PublicCreateQuickReplyDoc`: title, messageContent, attachmentKey ; required: title
- `PublicQuickReplyDoc`: id, title, messageContent, attachment, createdAt, updatedAt ; required: id, title, messageContent, attachment, createdAt, updatedAt
- `PublicCustomFieldListDoc`: data ; required: data
- `PublicCreateCustomFieldDoc`: name, type, description, options ; required: name, type
- `PublicCustomFieldDoc`: id, name, fieldKey, type, description, status, options, createdAt, updatedAt ; required: id, name, fieldKey, type, description, status, options, createdAt, updatedAt
- `PublicUpdateCustomFieldDoc`: name, description, options ; required: none declared
- `PublicBroadcastListDoc`: data, page, limit, total, totalPages, hasNext, hasPrev ; required: data, page, limit, total, totalPages, hasNext, hasPrev
- `PublicSendBroadcastDoc`: segmentId, filters, removedContactIds, addedContactIds, channelId, templateId, quickReplyId, name, allowMultiDaySend, headerMediaKey, templateBodyParameters, templateHeaderTextParameter, templateUrlButtonParameters ; required: filters, channelId, name
- `PublicSentBroadcastDoc`: broadcastId ; required: broadcastId
