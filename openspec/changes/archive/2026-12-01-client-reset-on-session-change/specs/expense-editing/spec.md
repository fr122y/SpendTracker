# Spec Delta

## ADDED Requirements

### Requirement: Deferred deletes belong to the user who made them

A waiting delete stored in the browser MUST belong to the user who confirmed it. A page load by another user MUST NOT send it and MUST NOT erase it; it MUST be sent when its owner next loads the app in that browser. Another user's stored delete MUST be dropped 30 days after it fell due. A stored delete without an owner (old format) MUST be dropped without being sent.

#### Scenario: Another user loads the app

- **GIVEN** user A closed the tab while a delete was waiting and it was not confirmed by the server
- **WHEN** user B signs in on the same browser
- **THEN** the delete is not sent and stays stored
- **AND** when A signs in again the delete is sent and the record stays hidden until then

#### Scenario: Stored delete without an owner

- **GIVEN** a stored delete in the old format without an owner
- **WHEN** any user loads the app
- **THEN** the delete is not sent
- **AND** it is removed from storage

#### Scenario: Another user's delete past its maximum age

- **GIVEN** a stored delete of user A fell due more than 30 days ago
- **WHEN** user B loads the app on the same browser
- **THEN** the delete is removed from storage without being sent
