import { useCallback, useState } from 'react'

function autoPicturesKey(key: string): string {
  return `nexli.pictures.auto.${key}`
}

/** Fill in missing pictures for this list without being asked. */
export function readAutoPictures(key: string): boolean {
  try {
    return localStorage.getItem(autoPicturesKey(key)) === 'on'
  } catch {
    return false
  }
}

export function writeAutoPictures(key: string, on: boolean): void {
  try {
    localStorage.setItem(autoPicturesKey(key), on ? 'on' : 'off')
  } catch {
    /* storage can be unavailable */
  }
}

/** Per browser, per list — switching it on never changes anyone else's view. */
export function useAutoPictures(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => readAutoPictures(key))
  const update = useCallback(
    (next: boolean) => {
      setOn(next)
      writeAutoPictures(key, next)
    },
    [key],
  )
  return [on, update]
}
