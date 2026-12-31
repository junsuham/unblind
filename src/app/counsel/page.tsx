import { redirect } from 'next/navigation'

/** The weekly manitto flow was retired; old links land on the app home instead. */
export default function CounselRedirectPage() {
  redirect('/')
}
