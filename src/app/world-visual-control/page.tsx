import { redirect } from 'next/navigation'
import { world } from '../ai-console/admin-navigation'

export default function WorldVisualControlPage() {
  redirect(world)
}
