'use client'

import { useProjectStore } from '@/entities/project'
import {
  getTextLimitMessage,
  holdSubmittedDraft,
  isProjectNameTooLong,
  parseAmountInput,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_NAME_TOO_LONG_MESSAGE,
  useFormDraft,
  useSubmitLock,
} from '@/shared/lib'
import { Button, Input, MathInput } from '@/shared/ui'

interface CreateProjectFormProps {
  /** Called after a project is submitted, so the parent can close the form. */
  onCreated?: () => void
}

const DRAFT_KEY = 'create-project'

export function CreateProjectForm({ onCreated }: CreateProjectFormProps = {}) {
  const [name, setName] = useFormDraft(DRAFT_KEY, 'name', '', {
    input: true,
  })
  const [budget, setBudget] = useFormDraft(DRAFT_KEY, 'budget', '', {
    input: true,
  })

  const addProject = useProjectStore((state) => state.addProject)
  const runLocked = useSubmitLock()

  const parsedBudget = parseAmountInput(budget)
  const isFormValid =
    Boolean(name.trim()) && !isProjectNameTooLong(name) && parsedBudget.ok

  const submit = () => {
    if (!isFormValid) return

    // The form clears at once, but keeps what was submitted until the save
    // succeeds: an expired session brings it back after sign-in.
    const release = holdSubmittedDraft(DRAFT_KEY)
    void Promise.resolve(
      addProject({
        id: crypto.randomUUID(),
        name: name.trim(),
        budget: parsedBudget.value,
      })
    ).then((saved) => {
      if (saved !== false) release()
    })

    setName('')
    setBudget('')
    onCreated?.()
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void runLocked(submit)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        placeholder="Название проекта"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={PROJECT_NAME_MAX_LENGTH}
        error={getTextLimitMessage(
          name,
          PROJECT_NAME_MAX_LENGTH,
          PROJECT_NAME_TOO_LONG_MESSAGE
        )}
      />
      <MathInput
        placeholder="Бюджет, напр. 50000+5000"
        aria-label="Бюджет проекта"
        value={budget}
        onValueChange={(value) => setBudget(value)}
      />
      <Button type="submit" disabled={!isFormValid}>
        Создать проект
      </Button>
    </form>
  )
}
