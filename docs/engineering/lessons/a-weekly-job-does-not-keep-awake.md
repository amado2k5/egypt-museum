Summary: compare the period of a job with the limit that it must beat, and look for the case in which the job does nothing.

The document of the graph service said that the weekly sync keeps the database awake. The limit is 72 hours, and a week
has 168. The scheduled sync also skips an empty database, so before the first load it wrote nothing at all.

How to apply:
- Write the two numbers beside each other in the document: how often the job runs, and how long the service waits.
- Ask what the job does on the day it has nothing to do. A job that writes only differences may write nothing.
- Let the job that keeps a service awake be small, daily, and red when the service does not answer. Here it is the
  graph Worker, which runs from the first deploy on; a workflow with a timer would write before the owner starts anything.
