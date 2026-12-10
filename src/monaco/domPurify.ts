import createDOMPurify from 'dompurify'

// Monaco adds and clears hooks during sanitization. Give it a separate instance.
export default createDOMPurify()
