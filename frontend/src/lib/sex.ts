
export const SEXES: readonly ('male' | 'female')[] = ['male', 'female']

export const cleanSex = (value: unknown): 'male' | 'female' | null => (value === 'male' || value === 'female' ? value : null)
