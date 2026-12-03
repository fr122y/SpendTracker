import { render, screen, fireEvent, waitFor } from '@testing-library/react'

import {
  PERSISTED_DRAFTS_KEY,
  persistFormDrafts,
  resetFormDrafts,
} from '@/shared/lib/hooks/use-form-draft'

import { CreateProjectForm } from '../ui/create-project-form'

const mockProjects = [
  {
    id: '1',
    name: 'Ремонт',
    budget: 100000,
    color: '#10b981',
    createdAt: '2024-01-01',
  },
]

const mockAddProject = jest.fn()
const mockDeleteProject = jest.fn()

jest.mock('@/entities/project', () => ({
  useProjects: () => ({
    data: mockProjects,
    isLoading: false,
  }),
  useAddProject: () => ({ mutate: mockAddProject, isPending: false }),
  useDeleteProject: () => ({ mutate: mockDeleteProject, isPending: false }),
  useProjectStore: (
    selector: (state: {
      projects: typeof mockProjects
      addProject: jest.Mock
      deleteProject: jest.Mock
    }) => unknown
  ) =>
    selector({
      projects: mockProjects,
      addProject: mockAddProject,
      deleteProject: mockDeleteProject,
    }),
}))

// Form drafts outlive a rendered form; start every test with empty ones.
beforeEach(() => {
  resetFormDrafts()
  window.sessionStorage.clear()
})

function persistedDraft(): Record<string, unknown> {
  persistFormDrafts()
  return JSON.parse(
    window.sessionStorage.getItem(PERSISTED_DRAFTS_KEY) ?? '{}'
  ) as Record<string, unknown>
}

function submitProject(name: string, budget: string) {
  fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
    target: { value: name },
  })
  fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
    target: { value: budget },
  })
  fireEvent.click(screen.getByRole('button', { name: /создать проект/i }))
}

describe('CreateProjectForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders form with name and budget inputs', () => {
    render(<CreateProjectForm />)

    expect(screen.getByPlaceholderText(/название проекта/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/бюджет/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /создать проект/i })
    ).toBeInTheDocument()
  })

  it('creates project with name and budget', async () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
      target: { value: '50000' },
    })
    fireEvent.click(screen.getByRole('button', { name: /создать проект/i }))

    await waitFor(() => {
      expect(mockAddProject).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Отпуск',
          budget: 50000,
        })
      )
    })
  })

  it('creates one project for a rapid triple submit', async () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
      target: { value: '50000' },
    })
    const form = screen
      .getByRole('button', { name: /создать проект/i })
      .closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => expect(mockAddProject).toHaveBeenCalledTimes(1))
  })

  it('resets form after creating project', async () => {
    render(<CreateProjectForm />)

    const nameInput = screen.getByPlaceholderText(/название проекта/i)
    const budgetInput = screen.getByPlaceholderText(/бюджет/i)

    fireEvent.change(nameInput, { target: { value: 'Отпуск' } })
    fireEvent.change(budgetInput, { target: { value: '50000' } })
    fireEvent.click(screen.getByRole('button', { name: /создать проект/i }))

    await waitFor(() => {
      expect(nameInput).toHaveValue('')
      expect(budgetInput).toHaveValue('')
    })
  })

  it('notifies the parent after creating a project', async () => {
    const onCreated = jest.fn()
    render(<CreateProjectForm onCreated={onCreated} />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
      target: { value: '50000' },
    })
    fireEvent.click(screen.getByRole('button', { name: /создать проект/i }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
  })

  it('limits the project name to 80 characters', () => {
    render(<CreateProjectForm />)

    const nameInput = screen.getByPlaceholderText(/название проекта/i)
    expect(nameInput).toHaveAttribute('maxLength', '80')

    fireEvent.change(nameInput, { target: { value: 'п'.repeat(80) } })
    expect(screen.getByText('Достигнут лимит: 80 символов')).toBeInTheDocument()
  })

  it('blocks submit for a name over 80 characters', () => {
    render(<CreateProjectForm />)

    submitProject('п'.repeat(81), '50000')

    expect(
      screen.getByText('Название проекта не длиннее 80 символов')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /создать проект/i })
    ).toBeDisabled()
    expect(mockAddProject).not.toHaveBeenCalled()
  })

  it('disables submit button when form is empty', () => {
    render(<CreateProjectForm />)

    const submitButton = screen.getByRole('button', { name: /создать проект/i })
    expect(submitButton).toBeDisabled()
  })

  it('disables submit button when only name is filled', () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })

    const submitButton = screen.getByRole('button', { name: /создать проект/i })
    expect(submitButton).toBeDisabled()
  })

  it('disables submit button when budget is zero or negative', () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
      target: { value: '0' },
    })

    const submitButton = screen.getByRole('button', { name: /создать проект/i })
    expect(submitButton).toBeDisabled()
  })

  it('enables submit for an expression while typing and submits on Enter', async () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    const budget = screen.getByPlaceholderText(/бюджет/i)
    fireEvent.change(budget, { target: { value: '50 000+5000' } })

    expect(
      screen.getByRole('button', { name: /создать проект/i })
    ).toBeEnabled()

    fireEvent.keyDown(budget, { key: 'Enter' })

    await waitFor(() =>
      expect(mockAddProject).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Отпуск', budget: 55000 })
      )
    )
  })

  it('keeps submit disabled for a budget above 100 000 000', () => {
    render(<CreateProjectForm />)

    fireEvent.change(screen.getByPlaceholderText(/название проекта/i), {
      target: { value: 'Отпуск' },
    })
    fireEvent.change(screen.getByPlaceholderText(/бюджет/i), {
      target: { value: '999999999999' },
    })

    expect(
      screen.getByRole('button', { name: /создать проект/i })
    ).toBeDisabled()
  })
  it('keeps a rejected project for the restore after sign-in', async () => {
    mockAddProject.mockResolvedValueOnce(false)
    render(<CreateProjectForm />)

    submitProject('Отпуск', '50000')

    await waitFor(() => expect(mockAddProject).toHaveBeenCalledTimes(1))
    expect(screen.getByPlaceholderText(/название проекта/i)).toHaveValue('')
    await waitFor(() =>
      expect(persistedDraft()).toMatchObject({
        'create-project:name': 'Отпуск',
        'create-project:budget': '50000',
      })
    )
  })

  it('forgets a submitted project once it is saved', async () => {
    mockAddProject.mockResolvedValueOnce(true)
    render(<CreateProjectForm />)

    submitProject('Отпуск', '50000')

    await waitFor(() => expect(mockAddProject).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(persistedDraft()).toMatchObject({ 'create-project:name': '' })
    )
  })
})
