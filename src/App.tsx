import { useRoute } from './lib/nav'
import ListScreen from './screens/ListScreen'
import Editor from './screens/Editor'
import Detail from './screens/Detail'
import Review from './screens/Review'
import Tilt from './screens/Tilt'

export default function App() {
  const r = useRoute()
  return (
    <div className="h-full max-w-xl mx-auto relative">
      {r.name === 'list' && <ListScreen tab={r.tab} />}
      {r.name === 'new' && <Editor key="new" />}
      {r.name === 'edit' && <Editor key={'e' + r.id} editId={r.id} />}
      {r.name === 'detail' && <Detail id={r.id} />}
      {r.name === 'review' && <Review />}
      {r.name === 'tilt' && <Tilt id={r.id} />}
    </div>
  )
}
