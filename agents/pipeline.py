from agents import build_reader_agent , build_search_agent , writer_chain , critic_chain

def run_research_pipeline(topic : str, progress_callback = None) -> dict:

    state = {}

    #search agent working 
    print("\n"+" ="*50)
    print("step 1 - search agent is working ...")
    print("="*50)

    search_agent = build_search_agent()
    search_result = search_agent.invoke({
        "messages" : [("user", f"Find recent, reliable and detailed information about: {topic}")]
    })
    
    tool_messages = [
        msg for msg in search_result["messages"]
        if getattr(msg, "name", None) == "web_search"
    ]

    if tool_messages:
        state["search_results"] = tool_messages[-1].content
    else:
        state["search_results"] = "No Tavily search results found."

    print("\n search result ",state['search_results'])

    if progress_callback:
        progress_callback(25)

    #step 2 - reader agent 
    print("\n"+" ="*50)
    print("step 2 - Reader agent is scraping top resources ...")
    print("="*50)

    reader_agent = build_reader_agent()
    reader_result = reader_agent.invoke({
        "messages": [("user",
            f"Based on the following search results about '{topic}', "
            f"pick the most relevant URL and scrape it for deeper content.\n\n"
            f"Search Results:\n{state['search_results'][:800]}"
        )]
    })

    tool_messages = [
        msg for msg in reader_result["messages"]
        if getattr(msg, "name", None) == "scrape_url"
    ]

    if tool_messages:
        state["scraped_content"] = tool_messages[-1].content
    else:
        state["scraped_content"] = (
            "No webpage content was returned by the scrape_url tool."
        )


    print("\nscraped content: \n", state['scraped_content'])

    if progress_callback:
        progress_callback(50)

    #step 3 - writer chain 

    print("\n"+" ="*50)
    print("step 3 - Writer is drafting the report ...")
    print("="*50)

    research_combined = (
        f"SEARCH RESULTS : \n {state['search_results']} \n\n"
        f"DETAILED SCRAPED CONTENT : \n {state['scraped_content']}"
    )

    state["report"] = writer_chain.invoke({
        "topic" : topic,
        "research" : research_combined
    })

    print("\n Final Report\n",state['report'])

    if progress_callback:
        progress_callback(75)

    #critic report 

    print("\n"+" ="*50)
    print("step 4 - critic is reviewing the report ")
    print("="*50)

    state["feedback"] = critic_chain.invoke({
        "report":state['report']
    })

    print("\n critic report \n", state['feedback'])

    if progress_callback:
        progress_callback(100)

    return state



if __name__ == "__main__":
    topic = input("\n Enter a research topic : ")
    run_research_pipeline(topic)
    
    